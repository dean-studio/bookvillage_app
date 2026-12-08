"use client";

import { useState, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getLibrarySettings, updateLibrarySetting } from "@/app/actions/settings";
import { LoadingBlock, ManageHead, SaveNote, SettingRow } from "../_parts";

export default function LibrarySettingsPage() {
  const [maxRentals, setMaxRentals] = useState("");
  const [rentalDays, setRentalDays] = useState("");
  const [newBookDays, setNewBookDays] = useState("");
  const [featuredDuration, setFeaturedDuration] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ key: string; type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    getLibrarySettings().then((s) => {
      setMaxRentals(s.max_rentals || "5");
      setRentalDays(s.rental_days || "14");
      setNewBookDays(s.new_book_days || "30");
      setFeaturedDuration(s.featured_duration_days || "14");
      setLoaded(true);
    });
  }, []);

  async function handleSave(key: string, value: string) {
    const num = parseInt(value, 10);
    if (isNaN(num)) return;
    if (key === "max_rentals" && (num < 1 || num > 20)) return;
    if (key === "rental_days" && (num < 1 || num > 90)) return;
    if (key === "new_book_days" && (num < 1 || num > 365)) return;
    if (key === "featured_duration_days" && (num < 1 || num > 90)) return;

    setMsg(null);
    setSavingKey(key);
    const result = await updateLibrarySetting(key, String(num));
    setSavingKey(null);
    if (result.success) {
      setMsg({ key, type: "success", text: "저장되었습니다." });
      setTimeout(() => setMsg(null), 2000);
    } else {
      setMsg({ key, type: "error", text: result.error || "저장에 실패했습니다." });
    }
  }

  return (
    <div>
      <ManageHead title="도서관 설정" />

      <div className="max-w-3xl space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>대출 설정</CardTitle>
          </CardHeader>
          <CardContent>
            {!loaded ? (
              <LoadingBlock />
            ) : (
              <>
              <SettingRow
                label="최대 대출 권수"
                onSave={() => handleSave("max_rentals", maxRentals)}
                saving={savingKey === "max_rentals"}
                disabled={savingKey !== null}
                note={msg?.key === "max_rentals" && <SaveNote type={msg.type} text={msg.text} />}
              >
                <Input
                  type="number"
                  min={1}
                  max={20}
                  value={maxRentals}
                  onChange={(e) => setMaxRentals(e.target.value)}
                  aria-label="최대 대출 권수"
                  className="num w-24 text-right text-xl"
                />
              </SettingRow>
              <SettingRow
                label="기본 대출 기간"
                onSave={() => handleSave("rental_days", rentalDays)}
                saving={savingKey === "rental_days"}
                disabled={savingKey !== null}
                note={msg?.key === "rental_days" && <SaveNote type={msg.type} text={msg.text} />}
              >
                <Input
                  type="number"
                  min={1}
                  max={90}
                  value={rentalDays}
                  onChange={(e) => setRentalDays(e.target.value)}
                  aria-label="기본 대출 기간"
                  className="num w-24 text-right text-xl"
                />
                <span className="text-sm text-muted-foreground">일</span>
              </SettingRow>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>신작 도서 설정</CardTitle>
          </CardHeader>
          <CardContent>
            {!loaded ? (
              <LoadingBlock />
            ) : (
              <>
              <SettingRow
                label="신작 기준 일수"
                hint="등록일 기준 이 기간 이내 도서를 신작으로 표시"
                onSave={() => handleSave("new_book_days", newBookDays)}
                saving={savingKey === "new_book_days"}
                disabled={savingKey !== null}
                note={msg?.key === "new_book_days" && <SaveNote type={msg.type} text={msg.text} />}
              >
                <Input
                  type="number"
                  min={1}
                  max={365}
                  value={newBookDays}
                  onChange={(e) => setNewBookDays(e.target.value)}
                  aria-label="신작 기준 일수"
                  className="num w-24 text-right text-xl"
                />
                <span className="text-sm text-muted-foreground">일</span>
              </SettingRow>
              <SettingRow
                label="수동 신작 지정 유지 기간"
                hint="수동으로 신작 지정 시 이 기간 후 자동 해제"
                onSave={() => handleSave("featured_duration_days", featuredDuration)}
                saving={savingKey === "featured_duration_days"}
                disabled={savingKey !== null}
                note={msg?.key === "featured_duration_days" && <SaveNote type={msg.type} text={msg.text} />}
              >
                <Input
                  type="number"
                  min={1}
                  max={90}
                  value={featuredDuration}
                  onChange={(e) => setFeaturedDuration(e.target.value)}
                  aria-label="수동 신작 지정 유지 기간"
                  className="num w-24 text-right text-xl"
                />
                <span className="text-sm text-muted-foreground">일</span>
              </SettingRow>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
