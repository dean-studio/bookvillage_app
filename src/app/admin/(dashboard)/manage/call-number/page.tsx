"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Ban, Globe2, Hash } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getLibrarySettings, hasCallNumberColumn, updateLibrarySetting } from "@/app/actions/settings";
import { callNumberLines, callNumberScheme, type CallNumberScheme } from "@/lib/call-number";
import { ChoiceTile, LoadingBlock, ManageHead, SaveNote } from "../_parts";

type Choice = CallNumberScheme | "off";

const CHOICES: { value: Choice; icon: typeof Hash; label: string; desc: string; example?: string }[] = [
  { value: "off", icon: Ban, label: "사용 안 함", desc: "책은 책장 위치로만 찾습니다. (지금까지와 같음)" },
  {
    value: "lcc",
    icon: Globe2,
    label: "LCC (미국 의회도서관 분류)",
    desc: "영어 원서가 많은 도서관. ISBN으로 등록할 때 LC 분류를 자동으로 채우고, 원서 저자는 영문으로 넣습니다.",
    example: "BT303.2 .B36 2006",
  },
  {
    value: "kdc",
    icon: Hash,
    label: "KDC · 직접 정한 방식",
    desc: "한국십진분류나 도서관이 정한 번호. 직접 입력하고, 띄어쓴 곳마다 라벨에서 한 줄로 나뉩니다.",
    example: "813.7 김75ㅎ v.2",
  },
];

export default function CallNumberSettingsPage() {
  const [loaded, setLoaded] = useState(false);
  const [columnReady, setColumnReady] = useState(false);
  const [choice, setChoice] = useState<Choice>("off");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    Promise.all([getLibrarySettings(), hasCallNumberColumn()]).then(([s, ready]) => {
      setChoice(callNumberScheme(s.call_number_scheme) ?? "off");
      setColumnReady(ready);
      setLoaded(true);
    });
  }, []);

  async function pick(next: Choice) {
    if (next === choice || saving) return;
    const prev = choice;
    setChoice(next);
    setSaving(true);
    setMsg(null);
    const result = await updateLibrarySetting("call_number_scheme", next);
    setSaving(false);
    if (result.success) {
      setMsg({ type: "success", text: "저장되었습니다." });
      setTimeout(() => setMsg(null), 2000);
    } else {
      setChoice(prev);
      setMsg({ type: "error", text: result.error || "저장에 실패했습니다." });
    }
  }

  return (
    <div>
      <ManageHead title="청구기호" busy={saving}>
        {msg && <SaveNote type={msg.type} text={msg.text} />}
      </ManageHead>

      {!loaded ? (
        <LoadingBlock />
      ) : (
        <div className="max-w-3xl space-y-6">
          {!columnReady && (
            <p className="panel p-3 text-sm text-ink-danger">
              이 도서관 데이터베이스에 아직 청구기호 칸이 없습니다. 딘웍스에 요청해 주시면 준비해 드립니다.
            </p>
          )}

          <Card>
            <CardHeader>
              <CardTitle>분류 방식</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">
                켜면 도서 등록·수정 화면에 청구기호 칸이 생기고, 이용자 검색에서 청구기호로 찾고 청구기호순으로 볼 수 있습니다.
                책 상세에는 서가 위치 위에 청구기호가 크게 보입니다.
              </p>
              <div className="grid gap-3">
                {CHOICES.map((c) => (
                  <ChoiceTile
                    key={c.value}
                    selected={choice === c.value}
                    disabled={saving || (!columnReady && c.value !== "off")}
                    onClick={() => pick(c.value)}
                    icon={c.icon}
                    label={c.label}
                    desc={c.desc}
                    extra={
                      c.example && c.value !== "off" ? (
                        <span className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                          라벨:
                          {callNumberLines(c.example, c.value).map((line, i) => (
                            <span key={i} className="rounded border border-line bg-white px-1.5 py-0.5 font-mono font-semibold text-black">
                              {line}
                            </span>
                          ))}
                        </span>
                      ) : undefined
                    }
                  />
                ))}
              </div>
              <p className="panel p-3 text-sm text-muted-foreground">
                끄면 화면에서만 숨겨지고, 이미 입력한 청구기호는 지워지지 않습니다. 라벨 인쇄는{" "}
                <Link href="/admin/books/call-labels" className="font-semibold text-foreground underline underline-offset-2">
                  청구기호 라벨
                </Link>{" "}
                메뉴에서 합니다.
              </p>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
