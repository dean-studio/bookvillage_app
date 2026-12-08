"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ArrowLeft, Loader2, UserPlus, AlertCircle } from "lucide-react";
import { getLibrarySettings } from "@/app/actions/settings";
import { createCardMember } from "@/app/actions/member-cards";
import { parseGroups } from "@/lib/member-card";
import { isAcademy, isHome } from "@/lib/site-mode";
import { createFamilyMember } from "@/app/actions/family";
import { createAcademyStudent } from "@/app/actions/academy";

export default function NewCardMemberPage() {
  const router = useRouter();
  const [groups, setGroups] = useState<string[]>([]);
  const [group, setGroup] = useState("");
  const [name, setName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [memo, setMemo] = useState("");
  const [error, setError] = useState<string | null>(null);
  // 학원 모드에서만: 학년·ZPD (academy_members)
  const [academy, setAcademy] = useState(false);
  const [grade, setGrade] = useState("");
  const [zpdLow, setZpdLow] = useState("");
  const [zpdHigh, setZpdHigh] = useState("");
  const [isPending, startTransition] = useTransition();
  // 가정 모드: 이름 + 비밀번호 4자리만 받는다 (휴대폰·반 없음)
  const [home, setHome] = useState(false);
  const [pin, setPin] = useState("");

  useEffect(() => {
    getLibrarySettings().then((s) => {
      const list = parseGroups(s.member_groups);
      setGroups(list);
      if (list.length > 0) setGroup(list[0]);
      setAcademy(isAcademy(s.site_type));
      setHome(isHome(s.site_type));
    });
  }, []);

  function handleCreateFamily() {
    setError(null);
    if (!name.trim()) {
      setError("이름을 입력해주세요.");
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      setError("비밀번호는 숫자 4자리로 정해주세요.");
      return;
    }
    startTransition(async () => {
      const result = await createFamilyMember({ name, pin });
      if (!result.success) {
        setError(result.error ?? "회원 생성에 실패했습니다.");
        return;
      }
      router.push("/admin/residents");
    });
  }

  function handleCreate() {
    setError(null);
    if (!group.trim()) {
      setError("반(그룹)을 선택하거나 입력해주세요.");
      return;
    }
    if (!name.trim()) {
      setError("이름을 입력해주세요.");
      return;
    }
    if (academy) {
      startTransition(async () => {
        const result = await createAcademyStudent({ name, group, contact_phone: contactPhone, memo, grade, zpd_low: zpdLow, zpd_high: zpdHigh });
        if (!result.success) {
          setError(result.error ?? "회원 생성에 실패했습니다.");
          return;
        }
        if (result.data?.warning) window.alert(result.data.warning);
        router.push("/admin/residents");
      });
      return;
    }
    startTransition(async () => {
      const result = await createCardMember({ name, group, contact_phone: contactPhone, memo });
      if (!result.success) {
        setError(result.error ?? "회원 생성에 실패했습니다.");
        return;
      }
      router.push("/admin/residents");
    });
  }

  if (home) {
    return (
      <div className="max-w-2xl">
        <Button variant="ghost" size="sm" className="mb-2 -ml-3" onClick={() => router.push("/admin/residents")}>
          <ArrowLeft className="mr-1 size-4" />
          회원 목록
        </Button>
        <div className="page-head">
          <h1 className="page-title">가족 추가</h1>
        </div>

        <div className="sheet">
          <div className="space-y-6 p-5 md:p-6">
            <div className="space-y-2">
              <label className="block font-bold">
                이름 <span className="text-ink-danger">*</span>
              </label>
              <Input
                className="h-14 text-lg!"
                placeholder="예: 김하늘"
                value={name}
                maxLength={20}
                autoFocus
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <label className="block font-bold">
                비밀번호 (숫자 4자리) <span className="text-ink-danger">*</span>
              </label>
              <Input
                className="h-14 text-lg! tracking-[0.5em]"
                placeholder="0000"
                inputMode="numeric"
                value={pin}
                maxLength={4}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
              />
              <p className="text-sm text-muted-foreground">
                로그인 화면에서 이름을 누르고 이 비밀번호를 누르면 들어갈 수 있어요. 잊어버리면 회원 상세에서 다시 정할 수 있어요.
              </p>
            </div>

            {error && (
              <p className="tone-danger flex items-center gap-2 rounded-[14px] p-3 font-semibold">
                <AlertCircle className="size-5 shrink-0" />
                {error}
              </p>
            )}

            <Button className="h-14 w-full text-lg font-semibold" onClick={handleCreateFamily} disabled={isPending}>
              {isPending ? <Loader2 className="size-5 mr-1 animate-spin" /> : <UserPlus className="size-5 mr-1" />}
              가족 등록
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl">
      <Button variant="ghost" size="sm" className="mb-2 -ml-3" onClick={() => router.push("/admin/residents")}>
        <ArrowLeft className="mr-1 size-4" />
        회원 목록
      </Button>
      <div className="page-head">
        <h1 className="page-title">회원 추가</h1>
      </div>

      <div className="sheet">
        <div className="space-y-6 p-5 md:p-6">
          <div className="space-y-2">
            <label className="block font-bold">
              반(그룹) <span className="text-ink-danger">*</span>
            </label>
            {groups.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {groups.map((g) => (
                  <button
                    key={g}
                    type="button"
                    className={"chip h-12 px-5! text-lg!" + (group === g ? " chip-on" : "")}
                    onClick={() => setGroup(g)}
                  >
                    {g}
                  </button>
                ))}
              </div>
            )}
            <Input
              className="h-14 text-lg!"
              placeholder="반 이름 직접 입력"
              value={group}
              maxLength={20}
              onChange={(e) => setGroup(e.target.value)}
            />
            {groups.length === 0 && (
              <p className="text-sm text-muted-foreground">
                관리 → 로그인·대출 방식에서 반 목록을 등록하면 버튼으로 선택할 수 있어요.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <label className="block font-bold">
              이름 <span className="text-ink-danger">*</span>
            </label>
            <Input
              className="h-14 text-lg!"
              placeholder="예: 김하늘"
              value={name}
              maxLength={20}
              autoFocus
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          {academy && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <label className="block font-bold">
                  학년 <span className="text-sm font-normal text-muted-foreground">(선택)</span>
                </label>
                <Input
                  className="h-14 text-lg!"
                  placeholder="예: 3 (미취학 0)"
                  inputMode="numeric"
                  value={grade}
                  maxLength={2}
                  onChange={(e) => setGrade(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <label className="block font-bold">
                  ZPD 하한 <span className="text-sm font-normal text-muted-foreground">(선택)</span>
                </label>
                <Input
                  className="h-14 text-lg!"
                  placeholder="예: 2.5"
                  inputMode="decimal"
                  value={zpdLow}
                  maxLength={4}
                  onChange={(e) => setZpdLow(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <label className="block font-bold">
                  ZPD 상한 <span className="text-sm font-normal text-muted-foreground">(선택)</span>
                </label>
                <Input
                  className="h-14 text-lg!"
                  placeholder="예: 3.8"
                  inputMode="decimal"
                  value={zpdHigh}
                  maxLength={4}
                  onChange={(e) => setZpdHigh(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="space-y-2">
            <label className="block font-bold">
              보호자 휴대폰 <span className="text-sm font-normal text-muted-foreground">(선택)</span>
            </label>
            <Input
              className="h-14 text-lg!"
              placeholder="010-0000-0000"
              inputMode="tel"
              value={contactPhone}
              maxLength={20}
              onChange={(e) => setContactPhone(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <label className="block font-bold">
              메모 <span className="text-sm font-normal text-muted-foreground">(선택)</span>
            </label>
            <textarea
              className="min-h-28 w-full rounded-lg border border-input bg-card px-3 py-2 text-lg! outline-none focus-visible:ring-[3px] focus-visible:ring-brand"
              placeholder="예: 형제 관계, 알레르기 등"
              value={memo}
              maxLength={500}
              onChange={(e) => setMemo(e.target.value)}
            />
          </div>

          {error && (
            <p className="tone-danger flex items-center gap-2 rounded-[14px] p-3 font-semibold">
              <AlertCircle className="size-5 shrink-0" />
              {error}
            </p>
          )}

          <Button className="h-14 w-full text-lg font-semibold" onClick={handleCreate} disabled={isPending}>
            {isPending ? <Loader2 className="size-5 mr-1 animate-spin" /> : <UserPlus className="size-5 mr-1" />}
            회원 등록 (QR 카드 발급)
          </Button>
        </div>
      </div>
    </div>
  );
}
