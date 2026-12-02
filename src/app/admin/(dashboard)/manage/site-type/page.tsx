"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Building2, GraduationCap, TreePine, Baby, NotebookPen, House, Loader2, Check } from "lucide-react";
import { getLibrarySettings, updateLibrarySetting } from "@/app/actions/settings";
import { isAcademy, isHome, isKindergarten } from "@/lib/site-mode";

const SITE_TYPES = [
  {
    value: "apartment",
    label: "아파트",
    desc: "동/호수로 주민을 구분합니다",
    example: "예: 101동 1201호",
    icon: Building2,
  },
  {
    value: "school",
    label: "학교",
    desc: "학년/반으로 학생을 구분합니다",
    example: "예: 3학년 2반",
    icon: GraduationCap,
  },
  {
    value: "village",
    label: "마을",
    desc: "지번으로 주민을 구분합니다",
    example: "예: 300-3",
    icon: TreePine,
  },
  {
    value: "kindergarten",
    label: "유치원",
    desc: "반으로 아이를 구분하고 QR 회원카드로 대출합니다",
    example: "예: 햇님반",
    icon: Baby,
  },
  {
    value: "academy",
    label: "학원",
    desc: "반으로 학생을 구분하고 QR 회원카드로 대출합니다",
    example: "예: 영어 A반",
    icon: NotebookPen,
  },
  {
    value: "home",
    label: "가정",
    desc: "가족 이름을 누르고 비밀번호 4자리로 로그인합니다",
    example: "예: 엄마가 아이들 이름으로 등록",
    icon: House,
  },
] as const;

// 유치원 선택 시 함께 적용되는 로그인·대출 방식 (이후 개별 변경 가능)
// 리더기 대기 화면은 "지정한 기기만": 부모님 휴대폰은 일반 화면, 도서관 태블릿만 관리 화면에서 지정
const KINDERGARTEN_PRESET: Record<string, string> = {
  login_method: "qr",
  signup_mode: "admin_only",
  kiosk_mode: "device",
};

// 학원 선택 시 함께 적용되는 설정 (이후 개별 변경 가능). 학원을 고른 순간에만 저장한다.
const ACADEMY_PRESET: Record<string, string> = {
  login_method: "qr",
  signup_mode: "admin_only",
  kiosk_mode: "off",
  rental_days: "7",
  ar_enabled: "on",
  isbn_fallback: "openlibrary",
};

// 가정 선택 시: 가족 이름 + PIN 로그인, 회원은 관리자만 등록, 리더기 대출 OFF
const HOME_PRESET: Record<string, string> = {
  login_method: "pin",
  signup_mode: "admin_only",
  kiosk_mode: "off",
};

export default function SiteTypePage() {
  const router = useRouter();
  const [siteType, setSiteType] = useState("apartment");
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [presetApplied, setPresetApplied] = useState<"kindergarten" | "academy" | "home" | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    getLibrarySettings().then((s) => {
      setSiteType(s.site_type || "apartment");
      setLoaded(true);
    });
  }, []);

  async function handleSelect(value: string) {
    if (value === siteType) return;
    setSaving(true);
    const prev = siteType;
    setSiteType(value);
    setPresetApplied(null);
    setSaveError(null);
    const res = await updateLibrarySetting("site_type", value);
    if (!res.success) {
      setSiteType(prev);
      setSaveError("사이트 유형을 저장하지 못했습니다. 다시 시도해 주세요.");
      setSaving(false);
      return;
    }
    const preset = isKindergarten(value) ? KINDERGARTEN_PRESET : isAcademy(value) ? ACADEMY_PRESET : isHome(value) ? HOME_PRESET : null;
    if (preset) {
      const failed: string[] = [];
      for (const [key, v] of Object.entries(preset)) {
        const r = await updateLibrarySetting(key, v);
        if (!r.success) failed.push(key);
      }
      if (failed.length > 0) {
        setSaveError(`사이트 유형은 바꿨지만 함께 바꿀 설정 일부(${failed.join(", ")})를 저장하지 못했습니다. 다시 선택하거나 각 설정 화면에서 확인해 주세요.`);
      } else {
        setPresetApplied(isKindergarten(value) ? "kindergarten" : isAcademy(value) ? "academy" : "home");
      }
    }
    setSaving(false);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => router.push("/admin/manage")}>
          <ArrowLeft className="size-4 mr-1" />
          관리
        </Button>
        <h1 className="text-2xl font-bold">사이트 유형</h1>
      </div>

      <p className="text-muted-foreground">
        도서관이 운영되는 기관 유형을 선택하세요. 주민 회원가입 시 주소 입력 방식이 변경됩니다.
      </p>

      {!loaded ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {SITE_TYPES.map((t) => {
            const isSelected = siteType === t.value;
            return (
              <button
                key={t.value}
                onClick={() => handleSelect(t.value)}
                disabled={saving}
                className={`relative flex flex-col items-center gap-4 rounded-xl border-2 p-8 transition-all text-left ${
                  isSelected
                    ? "border-primary bg-primary/5 shadow-md"
                    : "border-border hover:border-primary/40 hover:bg-muted/50"
                } ${saving ? "opacity-60" : ""}`}
              >
                {isSelected && (
                  <div className="absolute top-3 right-3 rounded-full bg-primary p-1">
                    <Check className="size-4 text-primary-foreground" />
                  </div>
                )}
                <div className={`rounded-2xl p-4 ${isSelected ? "bg-primary/15" : "bg-muted"}`}>
                  <t.icon className={`size-10 ${isSelected ? "text-primary" : "text-muted-foreground"}`} />
                </div>
                <div className="text-center space-y-1.5">
                  <p className={`text-xl font-bold ${isSelected ? "text-primary" : ""}`}>
                    {t.label}
                  </p>
                  <p className="text-sm text-muted-foreground">{t.desc}</p>
                  <p className="text-xs text-muted-foreground/70">{t.example}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {saveError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
          {saveError}
        </div>
      )}

      {presetApplied === "kindergarten" && (
        <div className="rounded-lg border border-primary/40 bg-primary/5 p-4 text-sm space-y-2">
          <p className="font-semibold">로그인·대출 방식이 유치원용으로 함께 설정되었습니다.</p>
          <p className="text-muted-foreground">QR 회원카드 로그인(리더기·휴대폰 카메라) · 관리자만 회원 생성 · 리더기 대기 화면은 지정한 기기만</p>
          <p className="text-muted-foreground">도서관에 둘 태블릿은 그 기기에서 로그인·대출 방식 화면을 열어 지정해 주세요.</p>
          <Button size="sm" variant="outline" onClick={() => router.push("/admin/manage/access")}>
            로그인·대출 방식 확인
          </Button>
        </div>
      )}

      {presetApplied === "academy" && (
        <div className="rounded-lg border border-primary/40 bg-primary/5 p-4 text-sm space-y-2">
          <p className="font-semibold">로그인·대출 방식이 학원용으로 함께 설정되었습니다.</p>
          <p className="text-muted-foreground">
            QR 회원카드 로그인 · 관리자만 회원 생성 · 홈 화면 리더기 대출 OFF · 대출 기간 7일 · AR 정보 사용 · ISBN 보충 조회(Open Library) 사용
          </p>
          <p className="text-muted-foreground">다른 유형으로 바꿔도 이 설정은 그대로 남습니다. 필요하면 각 설정 화면에서 바꿔 주세요.</p>
          <Button size="sm" variant="outline" onClick={() => router.push("/admin/manage/access")}>
            로그인·대출 방식 확인
          </Button>
        </div>
      )}

      {presetApplied === "home" && (
        <div className="rounded-lg border border-primary/40 bg-primary/5 p-4 text-sm space-y-2">
          <p className="font-semibold">로그인 방식이 가정용으로 함께 설정되었습니다.</p>
          <p className="text-muted-foreground">가족 이름 + 비밀번호 4자리 로그인 · 관리자만 회원 생성 · 홈 화면 리더기 대출 OFF</p>
          <p className="text-muted-foreground">회원 목록 → 회원 추가에서 가족을 이름과 비밀번호로 등록해 주세요.</p>
          <Button size="sm" variant="outline" onClick={() => router.push("/admin/residents/new")}>
            가족 추가하기
          </Button>
        </div>
      )}

      {saving && (
        <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          저장 중...
        </div>
      )}
    </div>
  );
}
