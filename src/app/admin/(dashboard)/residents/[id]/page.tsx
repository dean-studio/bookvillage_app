"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter, useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ChevronLeft,
  Loader2,
  BookOpen,
  AlertTriangle,
  Candy,
  Plus,
  Minus,
  KeyRound,
  QrCode,
  Printer,
  RefreshCw,
  Pencil,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { getResidentDetail } from "@/app/actions/rentals";
import { adminResetResidentPin } from "@/app/actions/auth";
import { reissueMemberCard, updateCardMemberInfo } from "@/app/actions/member-cards";
import { isFamilyMemberCode, isMemberCardCode } from "@/lib/member-card";
import { QrCodeSvg } from "@/components/qr-code";
import { getUserJellyHistory, adminGiveJelly, adminDeductJelly } from "@/app/actions/jelly";
import { AcademyStudentCard } from "./academy-student-card";

type ResidentData = NonNullable<Awaited<ReturnType<typeof getResidentDetail>>>;

export default function AdminResidentDetailPage() {
  const router = useRouter();
  const params = useParams();
  const userId = params.id as string;

  const [data, setData] = useState<ResidentData | null>(null);
  const [isLoading, startTransition] = useTransition();

  // Jelly state
  type JellyHistoryItem = { id: string; amount: number; reason: string; description: string | null; book_title: string | null; created_at: string };
  const [jellyBalance, setJellyBalance] = useState<number | null>(null);
  const [jellyHistory, setJellyHistory] = useState<JellyHistoryItem[]>([]);
  const [isJellyLoaded, setIsJellyLoaded] = useState(false);
  const [isJellyLoading, startJellyTransition] = useTransition();
  const [jellyAmount, setJellyAmount] = useState("");
  const [jellyDesc, setJellyDesc] = useState("");
  const [jellyMsg, setJellyMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isJellyAction, startJellyAction] = useTransition();

  // PIN 재설정 state
  const [newPin, setNewPin] = useState("");
  const [pinMsg, setPinMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isPinAction, startPinAction] = useTransition();

  function handleResetPin() {
    if (!/^\d{4}$/.test(newPin)) {
      setPinMsg({ type: "error", text: "숫자 4자리를 입력하세요." });
      return;
    }
    setPinMsg(null);
    startPinAction(async () => {
      const result = await adminResetResidentPin(userId, newPin);
      if (result.success) {
        setPinMsg({ type: "success", text: `비밀번호가 ${newPin}(으)로 재설정되었습니다.` });
        setNewPin("");
      } else {
        setPinMsg({ type: "error", text: result.error || "재설정 실패" });
      }
    });
  }

  // QR 회원카드 재발급 state
  const [reissueConfirm, setReissueConfirm] = useState(false);
  const [cardMsg, setCardMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isCardAction, startCardAction] = useTransition();

  // 카드 회원 정보 수정 state
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: "", group: "", contact_phone: "", memo: "" });
  const [editMsg, setEditMsg] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();

  function startEdit() {
    if (!data) return;
    const p = data.profile;
    setForm({ name: p.name, group: p.dong_ho, contact_phone: p.contact_phone ?? "", memo: p.memo ?? "" });
    setEditMsg(null);
    setEditing(true);
  }

  function handleSaveInfo() {
    setEditMsg(null);
    startSaving(async () => {
      const result = await updateCardMemberInfo(userId, form);
      if (!result.success) {
        setEditMsg(result.error || "저장 실패");
        return;
      }
      const fresh = await getResidentDetail(userId);
      if (fresh) setData(fresh);
      setEditing(false);
    });
  }

  function handleReissue() {
    setCardMsg(null);
    startCardAction(async () => {
      const result = await reissueMemberCard(userId);
      setReissueConfirm(false);
      if (result.success && result.data) {
        const code = result.data.code;
        setData((prev) => (prev ? { ...prev, profile: { ...prev.profile, phone_number: code } } : prev));
        setCardMsg({ type: "success", text: "새 카드가 발급되었습니다. 기존 카드는 더 이상 사용할 수 없습니다." });
      } else {
        setCardMsg({ type: "error", text: result.error || "재발급 실패" });
      }
    });
  }

  useEffect(() => {
    startTransition(async () => {
      const result = await getResidentDetail(userId);
      if (result) setData(result);
    });
  }, [userId]);

  if (isLoading && !data) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" className="-ml-3" onClick={() => router.back()}>
          <ChevronLeft className="mr-1 size-4" /> 뒤로
        </Button>
        <div className="empty">
          <p>회원 정보를 찾을 수 없습니다.</p>
        </div>
      </div>
    );
  }

  const { profile, active_rentals, past_rentals } = data;
  const isCardMember = isMemberCardCode(profile.phone_number);
  // 가정 유형 가족 회원: phone_number 자리가 F 코드라 연락처로 보여주지 않는다
  const isFamilyMember = isFamilyMemberCode(profile.phone_number);

  function loadJelly() {
    startJellyTransition(async () => {
      const history = await getUserJellyHistory(userId);
      setJellyHistory(history as JellyHistoryItem[]);
      // Calculate balance from first entry's running total or sum
      // We'll fetch it from the balances via a simple approach
      const total = history.reduce((sum: number, h: JellyHistoryItem) => sum + h.amount, 0);
      setJellyBalance(total);
      setIsJellyLoaded(true);
    });
  }

  function handleJellyGive() {
    const amt = parseInt(jellyAmount, 10);
    if (!amt || amt <= 0 || !jellyDesc.trim()) return;
    setJellyMsg(null);
    startJellyAction(async () => {
      const result = await adminGiveJelly(userId, amt, jellyDesc.trim());
      if (result.success) {
        setJellyMsg({ type: "success", text: `${amt} 젤리 지급 완료` });
        setJellyAmount("");
        setJellyDesc("");
        loadJelly();
        setTimeout(() => setJellyMsg(null), 2000);
      } else {
        setJellyMsg({ type: "error", text: result.error || "지급 실패" });
      }
    });
  }

  function handleJellyDeduct() {
    const amt = parseInt(jellyAmount, 10);
    if (!amt || amt <= 0 || !jellyDesc.trim()) return;
    setJellyMsg(null);
    startJellyAction(async () => {
      const result = await adminDeductJelly(userId, amt, jellyDesc.trim());
      if (result.success) {
        setJellyMsg({ type: "success", text: `${amt} 젤리 차감 완료` });
        setJellyAmount("");
        setJellyDesc("");
        loadJelly();
        setTimeout(() => setJellyMsg(null), 2000);
      } else {
        setJellyMsg({ type: "error", text: result.error || "차감 실패" });
      }
    });
  }

  function jellyReasonLabel(reason: string): string {
    switch (reason) {
      case "checkout": return "도서 대출";
      case "return": return "도서 반납";
      case "report": return "독서록 작성";
      case "quiz": return "퀴즈 정답";
      case "admin_give": return "관리자 지급";
      case "admin_deduct": return "관리자 차감";
      default: return reason;
    }
  }

  const overdueCount = active_rentals.filter((r) => r.is_overdue).length;
  const msgClass = (type: "success" | "error") =>
    `text-sm font-semibold ${type === "success" ? "text-ink-ok" : "text-ink-danger"}`;

  return (
    <div>
      <Button variant="ghost" className="mb-2 -ml-3" onClick={() => router.back()}>
        <ChevronLeft className="mr-1 size-4" /> 뒤로
      </Button>

      {/* 머리: 누구인지 + 지금 상태 */}
      <div className="page-head">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-muted-foreground">회원 정보</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="page-title break-all">{profile.name}</h1>
            <span className="text-lg font-semibold text-muted-foreground">{profile.dong_ho}</span>
            {isCardMember && <Badge variant="outline">QR</Badge>}
            <Badge variant={active_rentals.length > 0 ? "info" : "muted"}>
              대출 중 {active_rentals.length}권
            </Badge>
            {overdueCount > 0 && (
              <Badge variant="destructive">
                <AlertTriangle className="mr-0.5 size-3" />
                연체 {overdueCount}권
              </Badge>
            )}
          </div>
        </div>
        {isCardMember && !editing && (
          <Button variant="outline" onClick={startEdit}>
            <Pencil className="mr-1 size-4" />
            수정
          </Button>
        )}
      </div>

      <div className="space-y-8">
        {/* 회원 정보 */}
        {editing ? (
          <div className="sheet max-w-xl space-y-4 p-5">
            {([
              ["name", "이름", 20],
              ["group", "반(소속)", 20],
              ["contact_phone", "보호자 휴대폰 (선택)", 20],
            ] as const).map(([key, label, max]) => (
              <div key={key}>
                <label className="field-label">{label}</label>
                <Input
                  className="h-12 text-lg!"
                  value={form[key]}
                  maxLength={max}
                  inputMode={key === "contact_phone" ? "tel" : undefined}
                  onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                />
              </div>
            ))}
            <div>
              <label className="field-label">메모 (선택)</label>
              <textarea
                className="min-h-24 w-full rounded-lg border border-input bg-card px-3 py-2 text-lg! outline-none focus-visible:ring-[3px] focus-visible:ring-brand"
                value={form.memo}
                maxLength={500}
                onChange={(e) => setForm((f) => ({ ...f, memo: e.target.value }))}
              />
            </div>
            {editMsg && <p className="text-sm font-semibold text-ink-danger">{editMsg}</p>}
            <div className="flex gap-2">
              <Button onClick={handleSaveInfo} disabled={isSaving}>
                {isSaving && <Loader2 className="mr-1 size-4 animate-spin" />}
                저장
              </Button>
              <Button variant="outline" onClick={() => setEditing(false)} disabled={isSaving}>
                취소
              </Button>
            </div>
          </div>
        ) : (
          <dl className="sheet grid grid-cols-2 gap-x-4 gap-y-4 p-4 md:grid-cols-4 md:p-5">
            <div className="min-w-0">
              <dt className="text-sm text-muted-foreground">이름</dt>
              <dd className="font-bold break-all">{profile.name}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-sm text-muted-foreground">{isCardMember ? "반(소속)" : "동/호수"}</dt>
              <dd className="font-bold break-all">{profile.dong_ho}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-sm text-muted-foreground">{isCardMember ? "카드 코드" : "연락처"}</dt>
              <dd className="font-mono break-all">{isFamilyMember ? "-" : profile.phone_number}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-sm text-muted-foreground">가입일</dt>
              <dd className="tabular-nums">{new Date(profile.created_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}</dd>
            </div>
            {isCardMember && (
              <>
                <div className="min-w-0">
                  <dt className="text-sm text-muted-foreground">보호자 휴대폰</dt>
                  <dd className="font-mono break-all">{profile.contact_phone || "-"}</dd>
                </div>
                <div className="col-span-2 min-w-0 md:col-span-3">
                  <dt className="text-sm text-muted-foreground">메모</dt>
                  <dd className="break-words whitespace-pre-wrap">{profile.memo || "-"}</dd>
                </div>
              </>
            )}
          </dl>
        )}

        <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_400px]">
          {/* 왼쪽: 대출 현황 → 이력 */}
          <div className="min-w-0 space-y-8">
            {/* 현재 대출 중 */}
            <section className="space-y-3">
              <h2 className="section-title flex items-center gap-2">
                <BookOpen className="size-4" />
                대출 중
                <Badge variant="secondary">{active_rentals.length}권</Badge>
              </h2>
              {active_rentals.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">대출 중인 도서가 없습니다.</p>
              ) : (
                <div className="sheet px-4">
                  {active_rentals.map((r) => (
                    <div
                      key={r.id}
                      className="list-row cursor-pointer"
                      onClick={() => router.push(`/admin/books/${r.book.id}`)}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{r.book.title}</p>
                        <p className="truncate text-sm text-muted-foreground">
                          {r.book.barcode} · 대출: {new Date(r.rented_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}
                        </p>
                      </div>
                      <Badge variant={r.is_overdue ? "destructive" : "info"} className="shrink-0">
                        {r.is_overdue ? (
                          <><AlertTriangle className="mr-1 size-3" />연체</>
                        ) : (
                          `~${new Date(r.due_date).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "short", day: "numeric" })}`
                        )}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 반납 이력 */}
            <section className="space-y-3">
              <h2 className="section-title">
                대출 이력
                <span className="ml-1.5 text-sm font-normal text-muted-foreground">
                  (최근 {past_rentals.length}건)
                </span>
              </h2>
              {past_rentals.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">반납 이력이 없습니다.</p>
              ) : (
                <>
                  <div className="sheet hidden px-4 py-1 md:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>도서명</TableHead>
                          <TableHead>대출일</TableHead>
                          <TableHead>반납예정일</TableHead>
                          <TableHead className="text-right">반납일</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {past_rentals.map((r) => (
                          <TableRow
                            key={r.id}
                            className="cursor-pointer"
                            onClick={() => router.push(`/admin/books/${r.book.id}`)}
                          >
                            <TableCell className="max-w-[320px]">
                              <div className="truncate font-semibold">{r.book.title}</div>
                              <div className="font-mono text-xs text-muted-foreground">{r.book.barcode}</div>
                            </TableCell>
                            <TableCell className="text-muted-foreground tabular-nums">
                              {new Date(r.rented_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}
                            </TableCell>
                            <TableCell className="text-muted-foreground tabular-nums">
                              {new Date(r.due_date).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {r.returned_at ? new Date(r.returned_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" }) : "-"}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  <div className="sheet px-4 md:hidden">
                    {past_rentals.map((r) => (
                      <div
                        key={r.id}
                        className="cursor-pointer space-y-1 border-b border-hairline py-3 last:border-0"
                        onClick={() => router.push(`/admin/books/${r.book.id}`)}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold">{r.book.title}</span>
                          <span className="shrink-0 text-xs text-muted-foreground">
                            반납: {r.returned_at ? new Date(r.returned_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" }) : "-"}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {r.book.barcode} · {new Date(r.rented_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })} ~ {new Date(r.due_date).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}
                        </p>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          </div>

          {/* 오른쪽: 학원 정보 · 카드/비밀번호 · 젤리 */}
          <div className="min-w-0 space-y-8">
            {/* 학원 정보 (학원 모드에서만 그려짐) */}
            <AcademyStudentCard userId={userId} />

            {/* QR 회원카드 */}
            {isCardMember && (
              <section className="space-y-3">
                <h2 className="section-title flex items-center gap-2">
                  <QrCode className="size-4" />
                  QR 회원카드
                </h2>
                <div className="sheet space-y-3 p-4">
                  <div className="flex flex-wrap items-center gap-4">
                    <QrCodeSvg value={profile.phone_number} className="size-32 rounded-md border border-line bg-white p-1" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <Button onClick={() => router.push(`/admin/residents/cards?ids=${profile.id}`)}>
                        <Printer className="mr-1 size-4" />
                        카드 인쇄
                      </Button>
                      <p className="text-sm text-muted-foreground">같은 카드를 다시 인쇄합니다. 기존 카드도 계속 사용할 수 있어요.</p>
                    </div>
                  </div>
                  <div className="space-y-2 border-t border-hairline pt-3">
                    {!reissueConfirm ? (
                      <Button size="sm" variant="ghost" className="-ml-2 text-muted-foreground" onClick={() => setReissueConfirm(true)}>
                        <RefreshCw className="mr-1 size-4" />
                        카드 재발급 (분실 시)
                      </Button>
                    ) : (
                      <div className="tone-danger flex flex-wrap items-center gap-2 rounded-[14px] p-3">
                        <span className="text-sm">새 코드로 재발급하면 <b>기존 카드는 사용할 수 없습니다.</b> 진행할까요?</span>
                        <Button size="sm" variant="destructive" className="bg-card" onClick={handleReissue} disabled={isCardAction}>
                          {isCardAction && <Loader2 className="mr-1 size-4 animate-spin" />}
                          재발급
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setReissueConfirm(false)} disabled={isCardAction}>
                          취소
                        </Button>
                      </div>
                    )}
                    {cardMsg && <p className={msgClass(cardMsg.type)}>{cardMsg.text}</p>}
                  </div>
                </div>
              </section>
            )}

            {/* 비밀번호(PIN) 재설정 */}
            {!isCardMember && (
              <section className="space-y-3">
                <h2 className="section-title flex items-center gap-2">
                  <KeyRound className="size-4" />
                  비밀번호(PIN) 재설정
                </h2>
                <div className="sheet space-y-3 p-4">
                  <p className="text-sm text-muted-foreground">
                    비밀번호는 암호화되어 저장되므로 조회할 수 없습니다. 주민이 비밀번호를 잊은 경우 새 PIN 4자리로 재설정해 주세요.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      inputMode="numeric"
                      maxLength={4}
                      placeholder="새 PIN 4자리"
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                      className="w-40 font-mono text-lg! tracking-widest placeholder:font-sans placeholder:text-base placeholder:tracking-normal"
                    />
                    <Button variant="outline" onClick={handleResetPin} disabled={isPinAction || newPin.length !== 4}>
                      {isPinAction ? <Loader2 className="mr-1 size-4 animate-spin" /> : <KeyRound className="mr-1 size-4" />}
                      재설정
                    </Button>
                  </div>
                  {pinMsg && <p className={msgClass(pinMsg.type)}>{pinMsg.text}</p>}
                </div>
              </section>
            )}

            {/* 젤리 현황 */}
            <section className="space-y-3">
              <h2 className="section-title flex items-center gap-2">
                <Candy className="size-4 fill-brand" />
                젤리
                {jellyBalance !== null && (
                  <Badge variant="brand">{jellyBalance} 젤리</Badge>
                )}
              </h2>
              {!isJellyLoaded ? (
                <Button variant="outline" className="w-full" onClick={loadJelly} disabled={isJellyLoading}>
                  {isJellyLoading ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Candy className="mr-2 size-4" />}
                  젤리 현황 보기
                </Button>
              ) : (
                <div className="space-y-4">
                  {/* Give/Deduct */}
                  <div className="panel space-y-3 p-4">
                    <div className="flex gap-2">
                      <Input
                        type="number"
                        placeholder="수량"
                        value={jellyAmount}
                        onChange={(e) => setJellyAmount(e.target.value)}
                        className="h-11 w-24 shrink-0"
                        min={1}
                      />
                      <Input
                        placeholder="사유 (필수)"
                        value={jellyDesc}
                        onChange={(e) => setJellyDesc(e.target.value)}
                        className="h-11 min-w-0 flex-1"
                      />
                    </div>
                    {(!jellyAmount || !jellyDesc.trim()) && (
                      <p className="text-xs text-muted-foreground">수량과 사유를 모두 입력해야 지급/차감이 가능합니다.</p>
                    )}
                    <div className="flex gap-2">
                      <Button onClick={handleJellyGive} disabled={isJellyAction || !jellyAmount || !jellyDesc.trim()} className="h-11 flex-1">
                        <Plus className="mr-1.5 size-4" />
                        지급
                      </Button>
                      <Button variant="destructive" onClick={handleJellyDeduct} disabled={isJellyAction || !jellyAmount || !jellyDesc.trim()} className="h-11 flex-1">
                        <Minus className="mr-1.5 size-4" />
                        차감
                      </Button>
                    </div>
                    {jellyMsg && <p className={msgClass(jellyMsg.type)}>{jellyMsg.text}</p>}
                  </div>

                  {/* History */}
                  {jellyHistory.length === 0 ? (
                    <p className="py-4 text-center text-sm text-muted-foreground">젤리 이력이 없습니다.</p>
                  ) : (
                    <div className="sheet max-h-60 overflow-y-auto px-4">
                      {jellyHistory.map((h) => (
                        <div key={h.id} className="list-row">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold">{jellyReasonLabel(h.reason)}</p>
                            {(h.book_title || h.description) && (
                              <p className="truncate text-xs text-muted-foreground">{h.book_title || h.description}</p>
                            )}
                            <p className="text-xs text-muted-foreground">
                              {new Date(h.created_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "short", day: "numeric", hour: "numeric", minute: "numeric" })}
                            </p>
                          </div>
                          <span className={`num shrink-0 text-lg ${h.amount > 0 ? "" : "text-ink-danger"}`}>
                            {h.amount > 0 ? "+" : ""}{h.amount}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
