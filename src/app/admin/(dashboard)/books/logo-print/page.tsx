"use client";

import { useState, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Printer, Trash2, Plus } from "lucide-react";
import { getPublicSettings } from "@/app/actions/settings";

export default function LogoPrintPage() {
  const [logoUrl, setLogoUrl] = useState("/logo.png");
  const [count, setCount] = useState("24");
  const [items, setItems] = useState(0);

  useEffect(() => {
    getPublicSettings().then((s) => {
      if (s.logo_url) setLogoUrl(s.logo_url);
    });
  }, []);

  function generate() {
    const n = Math.min(Math.max(parseInt(count, 10) || 1, 1), 500);
    setItems(n);
  }

  return (
    <div>
      <div className="page-head print:hidden">
        <h1 className="page-title">로고 인쇄</h1>
        {items > 0 && (
          <Button onClick={() => window.print()}>
            <Printer className="size-4" />
            인쇄
          </Button>
        )}
      </div>

      <Card className="mb-8 max-w-2xl print:hidden">
        <CardHeader>
          <CardTitle className="text-base">도서관 로고 스티커</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="flex h-20 w-28 shrink-0 items-center justify-center rounded-md border border-line bg-white p-2">
              <img src={logoUrl} alt="" className="h-10 object-contain" />
            </div>
            <div className="min-w-0">
              <span className="text-sm font-semibold">미리보기 로고:</span>
              <p className="text-sm text-muted-foreground">
                책 앞면에 붙일 도서관 로고를 인쇄합니다. 인쇄 시 3×2cm(바코드와 동일 크기)로 출력되며,
                테두리선을 따라 잘라 사용하세요.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-40">
              <label className="field-label">수량 (최대 500)</label>
              <Input
                type="number"
                value={count}
                onChange={(e) => setCount(e.target.value.replace(/[^0-9]/g, ""))}
              />
            </div>
            <Button onClick={generate}>
              <Plus className="size-4" />
              생성
            </Button>
          </div>
        </CardContent>
      </Card>

      {items > 0 && (
        <div className="space-y-3">
          <div className="flex items-end justify-between gap-3 border-b border-line pb-2 print:hidden">
            <h2 className="flex items-baseline gap-2 text-lg font-extrabold tracking-[-0.035em]">
              인쇄 미리보기
              <span className="text-sm font-semibold text-muted-foreground">{items}개</span>
            </h2>
            <Button variant="ghost" size="sm" className="shrink-0" onClick={() => setItems(0)}>
              <Trash2 className="size-4" />
              비우기
            </Button>
          </div>
          <div className="logo-print barcode-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 print:block">
            {Array.from({ length: items }).map((_, i) => (
              <div
                key={i}
                className="barcode-label flex flex-col items-center justify-center rounded-lg border bg-white p-2 print:rounded-none"
                style={{ minHeight: "120px" }}
              >
                <img src={logoUrl} alt="" className="w-[85%] h-[85%] object-contain" />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
