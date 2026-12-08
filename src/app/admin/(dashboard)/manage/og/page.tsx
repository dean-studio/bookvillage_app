"use client";

import { useState, useEffect, useTransition } from "react";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ImageIcon, Loader2 } from "lucide-react";
import { getLibrarySettings, updateLibrarySetting, uploadOgImage } from "@/app/actions/settings";
import { LoadingBlock, ManageHead, SaveNote, SettingRow } from "../_parts";

export default function OgSettingsPage() {
  const [ogTitle, setOgTitle] = useState("");
  const [ogDescription, setOgDescription] = useState("");
  const [ogImageUrl, setOgImageUrl] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ key: string; type: "success" | "error"; text: string } | null>(null);
  const [isUploadingOgImage, startUploadOgImage] = useTransition();

  useEffect(() => {
    getLibrarySettings().then((s) => {
      setOgTitle(s.og_title || s.apartment_name || "");
      setOgDescription(s.og_description || "");
      setOgImageUrl(s.og_image_url || "");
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

  function handleOgImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setMsg(null);
    startUploadOgImage(async () => {
      const formData = new FormData();
      formData.set("file", file);
      const result = await uploadOgImage(formData);
      if (result.success && result.url) {
        setOgImageUrl(result.url);
        setMsg({ key: "og_image_url", type: "success", text: "OG 이미지가 업로드되었습니다." });
        setTimeout(() => setMsg(null), 2000);
      } else {
        setMsg({ key: "og_image_url", type: "error", text: result.error || "OG 이미지 업로드에 실패했습니다." });
      }
    });
  }

  return (
    <div>
      <ManageHead title="OG 메타데이터" />

      <div className="grid max-w-6xl items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card>
          <CardHeader>
            <CardTitle>공유 시 표시되는 정보</CardTitle>
          </CardHeader>
          <CardContent>
            {!loaded ? (
              <LoadingBlock />
            ) : (
              <>
                <SettingRow
                  wide
                  label={<label htmlFor="og-title">OG 제목</label>}
                  onSave={() => handleSave("og_title", ogTitle)}
                  saving={savingKey === "og_title"}
                  disabled={savingKey !== null}
                  note={msg?.key === "og_title" && <SaveNote type={msg.type} text={msg.text} />}
                >
                  <Input
                    id="og-title"
                    type="text"
                    placeholder="예: 성남 중앙힐스테이트2차 도서관"
                    value={ogTitle}
                    onChange={(e) => setOgTitle(e.target.value)}
                    className="min-w-0 flex-1"
                  />
                </SettingRow>

                <SettingRow
                  wide
                  label={<label htmlFor="og-desc">OG 설명</label>}
                  onSave={() => handleSave("og_description", ogDescription)}
                  saving={savingKey === "og_description"}
                  disabled={savingKey !== null}
                  note={msg?.key === "og_description" && <SaveNote type={msg.type} text={msg.text} />}
                >
                  <Input
                    id="og-desc"
                    type="text"
                    placeholder="아파트 스마트 작은도서관"
                    value={ogDescription}
                    onChange={(e) => setOgDescription(e.target.value)}
                    className="min-w-0 flex-1"
                  />
                </SettingRow>

                <SettingRow
                  wide
                  label="OG 이미지"
                  hint="최대 2MB, 1200x630px 권장. 비어있으면 로고 이미지 사용"
                  onSave={() => handleSave("og_image_url", ogImageUrl)}
                  saving={savingKey === "og_image_url"}
                  disabled={savingKey !== null}
                  note={
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <Input
                          type="file"
                          accept="image/*"
                          onChange={handleOgImageUpload}
                          disabled={isUploadingOgImage}
                          className="max-w-xs"
                        />
                        {isUploadingOgImage && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
                      </div>
                      {msg?.key === "og_image_url" && <SaveNote type={msg.type} text={msg.text} />}
                    </div>
                  }
                >
                  <Input
                    type="text"
                    placeholder="또는 URL 직접 입력"
                    value={ogImageUrl}
                    onChange={(e) => setOgImageUrl(e.target.value)}
                    className="min-w-0 flex-1"
                  />
                </SettingRow>
              </>
            )}
          </CardContent>
        </Card>

        {/* 지금 입력한 값이 공유했을 때 어떻게 보이는지 (화면 표시만) */}
        <Card variant="panel">
          <CardHeader>
            <CardTitle>미리보기</CardTitle>
            <CardDescription>카카오톡·문자로 주소를 보냈을 때 보이는 모습이에요.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="sheet overflow-hidden">
              <div className="flex aspect-[1200/630] items-center justify-center border-b border-line bg-secondary">
                {ogImageUrl ? (
                  <img src={ogImageUrl} alt="OG 이미지" className="size-full object-cover" />
                ) : (
                  <ImageIcon className="size-8 text-muted-foreground" strokeWidth={1.5} />
                )}
              </div>
              <div className="p-3">
                <p className="truncate font-bold">{ogTitle || "OG 제목"}</p>
                <p className="line-clamp-2 text-sm text-muted-foreground">{ogDescription || "OG 설명"}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
