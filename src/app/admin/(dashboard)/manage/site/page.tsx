"use client";

import { useState, useEffect, useTransition } from "react";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Check, Loader2 } from "lucide-react";
import { getLibrarySettings, updateLibrarySetting, uploadLogo } from "@/app/actions/settings";
import { THEMES, type ThemeId, getThemeById } from "@/lib/themes";
import { cn } from "@/lib/utils";
import { LoadingBlock, ManageHead, SaveNote, SettingRow } from "../_parts";

// 기본 테마(옐로우)는 themes.ts 에 값이 비어 있고 globals.css :root 의 기본값을 쓴다
const DEFAULT_SOFT = "#f7f0af";
const DEFAULT_ON = "#000000";

function applyThemeToDOM(themeId: ThemeId) {
  const theme = getThemeById(themeId);
  if (!theme) return;
  const root = document.documentElement;
  const isDark = root.classList.contains("dark");
  // Reset to yellow defaults first (clear overrides)
  const vars = isDark ? theme.dark : theme.light;
  if (themeId === "yellow") {
    // Remove all overridden CSS variables
    const anyTheme = THEMES.find((t) => Object.keys(t.light).length > 0);
    if (anyTheme) {
      for (const key of Object.keys(anyTheme.light)) {
        root.style.removeProperty(key);
      }
    }
  } else {
    for (const [key, value] of Object.entries(vars)) {
      root.style.setProperty(key, value);
    }
  }
  root.setAttribute("data-theme", themeId);
}

const NAME_LABELS: Record<string, { label: string; placeholder: string }> = {
  apartment: { label: "아파트 이름", placeholder: "예: 책마을아파트" },
  school: { label: "학교 이름", placeholder: "예: 책마을초등학교" },
  village: { label: "마을 이름", placeholder: "예: 책마을" },
  kindergarten: { label: "유치원 이름", placeholder: "예: 책마을유치원" },
  academy: { label: "학원 이름", placeholder: "예: 책마을영어학원" },
};

export default function SiteSettingsPage() {
  const [siteType, setSiteType] = useState("apartment");
  const [colorTheme, setColorTheme] = useState("yellow");
  const [apartmentName, setApartmentName] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [kakaoChannelId, setKakaoChannelId] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ key: string; type: "success" | "error"; text: string } | null>(null);
  const [isUploadingLogo, startUploadLogo] = useTransition();

  useEffect(() => {
    getLibrarySettings().then((s) => {
      setSiteType(s.site_type || "apartment");
      setColorTheme(s.color_theme || "yellow");
      setApartmentName(s.apartment_name || "");
      setLogoUrl(s.logo_url || "");
      setKakaoChannelId(s.kakao_channel_id || "");
      setLoaded(true);
    });
  }, []);

  async function handleSave(key: string, value: string) {
    setMsg(null);
    setSavingKey(key);
    const result = await updateLibrarySetting(key, value);
    setSavingKey(null);
    if (result.success) {
      setMsg({ key, type: "success", text: "저장되었습니다." });
      setTimeout(() => setMsg(null), 2000);
    } else {
      setMsg({ key, type: "error", text: result.error || "저장에 실패했습니다." });
    }
  }

  function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setMsg(null);
    startUploadLogo(async () => {
      const formData = new FormData();
      formData.set("file", file);
      const result = await uploadLogo(formData);
      if (result.success && result.url) {
        setLogoUrl(result.url);
        setMsg({ key: "logo_url", type: "success", text: "로고가 업로드되었습니다." });
        setTimeout(() => setMsg(null), 2000);
      } else {
        setMsg({ key: "logo_url", type: "error", text: result.error || "로고 업로드에 실패했습니다." });
      }
    });
  }

  return (
    <div>
      <ManageHead title="사이트 기본정보" />

      <div className="max-w-3xl space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>도서관 정보</CardTitle>
          </CardHeader>
          <CardContent>
            {!loaded ? (
              <LoadingBlock />
            ) : (
              <>
                <SettingRow
                  wide
                  label={<label htmlFor="site-name">{NAME_LABELS[siteType]?.label ?? "이름"}</label>}
                  onSave={() => handleSave("apartment_name", apartmentName)}
                  saving={savingKey === "apartment_name"}
                  disabled={savingKey !== null}
                  note={msg?.key === "apartment_name" && <SaveNote type={msg.type} text={msg.text} />}
                >
                  <Input
                    id="site-name"
                    type="text"
                    placeholder={NAME_LABELS[siteType]?.placeholder ?? "예: 책마을"}
                    value={apartmentName}
                    onChange={(e) => setApartmentName(e.target.value)}
                    className="min-w-0 flex-1"
                  />
                </SettingRow>

                <div className="pt-4">
                  <p className="font-semibold">로고 이미지</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">최대 2MB, PNG/JPG 권장</p>
                  <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
                    {logoUrl && (
                      <div className="flex size-24 shrink-0 items-center justify-center rounded-[14px] border border-line bg-secondary p-2">
                        <img src={logoUrl} alt="현재 로고" className="max-h-20 object-contain" />
                      </div>
                    )}
                    <div className="flex min-w-0 items-center gap-2">
                      <Input
                        type="file"
                        accept="image/*"
                        onChange={handleLogoUpload}
                        disabled={isUploadingLogo}
                        className="max-w-xs"
                      />
                      {isUploadingLogo && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
                    </div>
                  </div>
                  {msg?.key === "logo_url" && <SaveNote type={msg.type} text={msg.text} className="mt-2" />}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>컬러 테마</CardTitle>
            <CardDescription>테마를 선택하면 바로 적용됩니다.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {!loaded ? (
              <LoadingBlock />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {THEMES.map((t) => {
                    const picked = colorTheme === t.id;
                    const soft = t.light["--brand-soft"] ?? DEFAULT_SOFT;
                    const on = t.light["--brand-foreground"] ?? DEFAULT_ON;
                    return (
                      <button
                        key={t.id}
                        onClick={async () => {
                          setColorTheme(t.id);
                          applyThemeToDOM(t.id);
                          await handleSave("color_theme", t.id);
                        }}
                        disabled={savingKey === "color_theme"}
                        aria-pressed={picked}
                        className={cn(
                          "sheet flex flex-col gap-2 !p-2.5 text-left transition-colors",
                          picked ? "border-[1.5px] bg-secondary" : "hover:bg-secondary",
                        )}
                      >
                        {/* 작은 화면 그림: 고른 메뉴(연한 강조색) + 점·버튼(진한 강조색) */}
                        <span
                          aria-hidden
                          className="flex h-16 w-full items-center gap-2 rounded-lg border border-line px-2.5"
                          style={{ backgroundColor: soft }}
                        >
                          <span
                            className="flex size-8 shrink-0 items-center justify-center rounded-full border border-line"
                            style={{ backgroundColor: t.preview, color: on }}
                          >
                            {picked && <Check className="size-4" strokeWidth={2.5} />}
                          </span>
                          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                            <span className="h-1.5 w-full rounded-full bg-black" />
                            <span className="h-1.5 w-2/3 rounded-full bg-black/40" />
                          </span>
                        </span>
                        <span className="flex items-center justify-between gap-1 px-0.5">
                          <span className={cn("text-sm", picked ? "font-bold" : "font-semibold text-muted-foreground")}>
                            {t.label}
                          </span>
                          {picked && <span className="text-xs font-semibold">사용 중</span>}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {savingKey === "color_theme" && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" />
                    저장 중...
                  </div>
                )}
                {msg?.key === "color_theme" && <SaveNote type={msg.type} text={msg.text} />}
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>카카오 채널 (고객 상담)</CardTitle>
            <CardDescription>
              입력하면 로그인 페이지에 카카오톡 상담 버튼이 표시됩니다. 비워두면 버튼이 숨겨집니다.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!loaded ? (
              <LoadingBlock />
            ) : (
              <SettingRow
                label={<label htmlFor="kakao-channel">채널 ID</label>}
                hint={
                  <>
                    카카오톡 채널 홈 URL에서 확인: pf.kakao.com/<strong>채널ID</strong>
                  </>
                }
                onSave={() => handleSave("kakao_channel_id", kakaoChannelId)}
                saving={savingKey === "kakao_channel_id"}
                disabled={savingKey !== null}
                note={msg?.key === "kakao_channel_id" && <SaveNote type={msg.type} text={msg.text} />}
              >
                <Input
                  id="kakao-channel"
                  type="text"
                  placeholder="예: _ZeUTxl"
                  value={kakaoChannelId}
                  onChange={(e) => setKakaoChannelId(e.target.value)}
                  className="w-full sm:w-56"
                />
              </SettingRow>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
