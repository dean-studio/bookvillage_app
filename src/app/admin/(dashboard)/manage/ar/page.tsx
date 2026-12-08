"use client";

import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getLibrarySettings, updateLibrarySetting } from "@/app/actions/settings";
import { isFlagOn } from "@/lib/site-mode";
import { LoadingBlock, ManageHead, SaveNote, Toggle } from "../_parts";

export default function ArSettingsPage() {
  const [loaded, setLoaded] = useState(false);
  const [arOn, setArOn] = useState(false);
  const [openLibraryOn, setOpenLibraryOn] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    getLibrarySettings().then((s) => {
      setArOn(isFlagOn(s, "ar_enabled"));
      setOpenLibraryOn(s.isbn_fallback === "openlibrary");
      setLoaded(true);
    });
  }, []);

  async function save(key: string, value: string) {
    setSaving(key);
    setMsg(null);
    const result = await updateLibrarySetting(key, value);
    setSaving(null);
    if (result.success) {
      setMsg({ type: "success", text: "저장되었습니다." });
      setTimeout(() => setMsg(null), 2000);
    } else {
      setMsg({ type: "error", text: result.error || "저장에 실패했습니다." });
    }
    return result.success;
  }

  async function toggleAr() {
    const next = !arOn;
    setArOn(next);
    const ok = await save("ar_enabled", next ? "on" : "off");
    if (!ok) setArOn(!next);
  }

  async function toggleOpenLibrary() {
    const next = !openLibraryOn;
    setOpenLibraryOn(next);
    const ok = await save("isbn_fallback", next ? "openlibrary" : "none");
    if (!ok) setOpenLibraryOn(!next);
  }

  return (
    <div>
      <ManageHead title="원서·AR 레벨" busy={!!saving}>
        {msg && <SaveNote type={msg.type} text={msg.text} />}
      </ManageHead>

      {!loaded ? (
        <LoadingBlock />
      ) : (
        <div className="max-w-3xl space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>AR 레벨 정보</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-semibold">AR 레벨 정보 사용</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    도서 등록·수정 화면에 AR 칸(Book Level, Points, Quiz No, Interest)이 생기고,
                    도서 검색에서 레벨로 찾고 레벨순으로 볼 수 있습니다.
                  </p>
                </div>
                <Toggle on={arOn} disabled={!!saving} onToggle={toggleAr} label="AR 레벨 정보 사용" />
              </div>
              <p className="panel p-3 text-sm text-muted-foreground">
                끄면 화면에서만 숨겨지고, 이미 입력한 AR 정보는 지워지지 않습니다.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>원서 ISBN 보충 조회</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-semibold">Open Library에서 보충 조회</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    바코드(ISBN)로 책 정보를 찾을 때 카카오에 없으면 Open Library(해외 도서 정보)에서 제목·저자·출판사·표지를 가져옵니다. 영어 원서가 많을 때 켜세요.
                  </p>
                </div>
                <Toggle
                  on={openLibraryOn}
                  disabled={!!saving}
                  onToggle={toggleOpenLibrary}
                  label="Open Library에서 보충 조회"
                />
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
