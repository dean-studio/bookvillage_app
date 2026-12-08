"use client";

import { useState, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Candy } from "lucide-react";
import { getLibrarySettings, updateLibrarySetting } from "@/app/actions/settings";
import { LoadingBlock, ManageHead, SaveNote, SettingRow } from "../_parts";

export default function JellySettingsPage() {
  const [jellyCheckout, setJellyCheckout] = useState("");
  const [jellyReturn, setJellyReturn] = useState("");
  const [jellyReport, setJellyReport] = useState("");
  const [jellyQuiz, setJellyQuiz] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ key: string; type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    getLibrarySettings().then((s) => {
      setJellyCheckout(s.jelly_checkout || "5");
      setJellyReturn(s.jelly_return || "5");
      setJellyReport(s.jelly_report || "10");
      setJellyQuiz(s.jelly_quiz || "3");
      setLoaded(true);
    });
  }, []);

  async function handleSave(key: string, value: string) {
    const num = parseInt(value, 10);
    if (isNaN(num) || num < 0 || num > 100) return;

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

  const items = [
    { key: "jelly_checkout", label: "도서 대출", value: jellyCheckout, setter: setJellyCheckout },
    { key: "jelly_return", label: "도서 반납", value: jellyReturn, setter: setJellyReturn },
    { key: "jelly_report", label: "독서록 작성", value: jellyReport, setter: setJellyReport },
    { key: "jelly_quiz", label: "퀴즈 정답", value: jellyQuiz, setter: setJellyQuiz },
  ];

  return (
    <div>
      <ManageHead title="젤리 포인트 설정" />

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Candy className="size-5 fill-brand" />
            활동별 젤리 지급량
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!loaded ? (
            <LoadingBlock />
          ) : (
            items.map(({ key, label, value, setter }) => (
              <SettingRow
                key={key}
                label={`${label} 시 지급 젤리`}
                onSave={() => handleSave(key, value)}
                saving={savingKey === key}
                disabled={savingKey !== null}
                note={msg?.key === key && <SaveNote type={msg.type} text={msg.text} />}
              >
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={value}
                  onChange={(e) => setter(e.target.value)}
                  aria-label={`${label} 시 지급 젤리`}
                  className="num w-24 text-right text-xl"
                />
                <span className="text-sm text-muted-foreground">젤리</span>
              </SettingRow>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
