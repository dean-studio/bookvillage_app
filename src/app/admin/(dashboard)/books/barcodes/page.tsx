"use client";

import { useState, useRef, useEffect, useTransition } from "react";
import JsBarcode from "jsbarcode";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Barcode as Printer, Plus, Trash2, Wand2, Loader2, ImageIcon, Upload } from "lucide-react";
import { generateBarcodes } from "@/app/actions/books";
import { getPublicSettings, uploadBarcodeLogo, setBarcodeLogoMode } from "@/app/actions/settings";

// 라벨 로고: 올린 라벨 로고(custom) → 없으면 사이트 로고(site) → "none" 이면 로고 없이
type LogoMode = "custom" | "site" | "none";

function BarcodeSvg({ value }: { value: string }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    try {
      JsBarcode(ref.current, value, {
        format: "CODE128",
        width: 1.5,
        height: 40,
        fontSize: 13,
        margin: 2,
        displayValue: true,
      });
    } catch {
      // invalid value — ignore
    }
  }, [value]);
  return <svg ref={ref} className="max-w-full" />;
}

export default function BarcodesPage() {
  const [count, setCount] = useState("12");
  const [manual, setManual] = useState("");
  const [codes, setCodes] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [isGenerating, startGenerate] = useTransition();
  const [siteLogo, setSiteLogo] = useState("/logo.png");
  const [customLogo, setCustomLogo] = useState("");
  const [logoMode, setLogoMode] = useState<LogoMode>("site");
  const [logoMsg, setLogoMsg] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [isSavingLogo, startSaveLogo] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getPublicSettings().then((s) => {
      if (s.logo_url) setSiteLogo(s.logo_url);
      if (s.barcode_logo_url === "none") setLogoMode("none");
      else if (s.barcode_logo_url) {
        setCustomLogo(s.barcode_logo_url);
        setLogoMode("custom");
      }
    });
  }, []);

  const labelLogo = logoMode === "none" ? "" : logoMode === "custom" && customLogo ? customLogo : siteLogo;

  function onPickLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    // 서버 액션 요청 본문 기본 한도가 1MB 라서 미리 막는다
    if (file.size > 1024 * 1024) {
      setLogoMsg({ type: "error", text: "1MB 이하 이미지로 올려 주세요." });
      return;
    }
    setLogoMsg(null);
    const fd = new FormData();
    fd.append("file", file);
    startSaveLogo(async () => {
      const r = await uploadBarcodeLogo(fd);
      if (r.success && r.url) {
        setCustomLogo(r.url);
        setLogoMode("custom");
        setLogoMsg({ type: "ok", text: "라벨 로고를 올렸습니다. 이제 바코드 위에 이 로고가 찍힙니다." });
      } else {
        setLogoMsg({ type: "error", text: r.error ?? "로고 업로드에 실패했습니다." });
      }
    });
  }

  function changeLogoMode(mode: "site" | "none") {
    setLogoMsg(null);
    startSaveLogo(async () => {
      const r = await setBarcodeLogoMode(mode);
      if (r.success) {
        setCustomLogo("");
        setLogoMode(mode);
        setLogoMsg({ type: "ok", text: mode === "none" ? "로고 없이 바코드만 인쇄합니다." : "사이트 로고를 씁니다." });
      } else {
        setLogoMsg({ type: "error", text: r.error ?? "설정 저장에 실패했습니다." });
      }
    });
  }

  function generateAuto() {
    setError("");
    const n = Math.min(Math.max(parseInt(count, 10) || 1, 1), 1000);
    startGenerate(async () => {
      const result = await generateBarcodes(n);
      if (result.success && result.data) {
        setCodes(result.data.codes);
      } else {
        setError(result.error ?? "번호 생성에 실패했습니다.");
      }
    });
  }

  function generateManual() {
    const list = manual
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 1000);
    setCodes(list);
  }

  function clearAll() {
    setCodes([]);
  }

  return (
    <div>
      <div className="page-head print:hidden">
        <h1 className="page-title">자체 바코드 생성</h1>
        {codes.length > 0 && (
          <Button onClick={() => window.print()}>
            <Printer className="size-4" />
            인쇄
          </Button>
        )}
      </div>

      {/* 라벨 로고 */}
      <Card className="mb-4 print:hidden">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ImageIcon className="size-4" />
            라벨 로고
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            바코드 위에 찍을 로고를 따로 올릴 수 있습니다. 올리지 않으면 사이트 로고(관리 → 사이트 기본정보)가 찍힙니다.
            가로로 긴 PNG(배경 투명)가 잘 맞습니다. 1MB 이하.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex h-24 w-48 items-center justify-center rounded-lg border border-line bg-white p-2">
              {labelLogo ? (
                <img src={labelLogo} alt="라벨 로고 미리보기" className="max-h-full max-w-full object-contain" />
              ) : (
                <span className="text-sm text-muted-foreground">로고 없음</span>
              )}
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">
                지금:{" "}
                {logoMode === "custom" && customLogo ? "올린 라벨 로고" : logoMode === "none" ? "로고 없이 바코드만" : "사이트 로고"}
              </p>
              <div className="flex flex-wrap gap-2">
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickLogo} />
                <Button size="sm" onClick={() => fileRef.current?.click()} disabled={isSavingLogo}>
                  {isSavingLogo ? <Loader2 className="size-4 mr-1 animate-spin" /> : <Upload className="size-4 mr-1" />}
                  로고 올리기
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => changeLogoMode("site")}
                  disabled={isSavingLogo || (logoMode === "site" && !customLogo)}
                >
                  사이트 로고 쓰기
                </Button>
                <Button size="sm" variant="outline" onClick={() => changeLogoMode("none")} disabled={isSavingLogo || logoMode === "none"}>
                  로고 없이
                </Button>
              </div>
            </div>
          </div>
          {logoMsg && (
            <p className={`text-sm ${logoMsg.type === "error" ? "text-ink-danger" : "text-foreground font-semibold"}`}>{logoMsg.text}</p>
          )}
        </CardContent>
      </Card>

      <div className="mb-8 grid gap-4 lg:grid-cols-2 print:hidden">
        {/* 자동 생성 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Wand2 className="size-4" />
              자동 번호 생성
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              기존에 등록된 자체 바코드와 겹치지 않는 새 번호를 자동으로 만들어 줍니다.
              (형식: BV000001)
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-40">
                <label className="field-label">수량 (최대 1000)</label>
                <Input
                  type="number"
                  value={count}
                  onChange={(e) => setCount(e.target.value.replace(/[^0-9]/g, ""))}
                />
              </div>
              <Button onClick={generateAuto} disabled={isGenerating}>
                {isGenerating ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                없는 번호 자동 생성
              </Button>
            </div>
            {error && <p className="text-sm text-ink-danger">{error}</p>}
          </CardContent>
        </Card>

        {/* 직접 입력 */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">직접 입력</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <textarea
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="바코드 번호를 줄바꿈 또는 쉼표로 구분해 입력하세요"
              className="min-h-24 w-full rounded-lg border border-input bg-card px-3 py-2 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-brand"
            />
            <Button variant="outline" onClick={generateManual}>
              <Plus className="size-4" />
              목록 만들기
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* 미리보기 / 인쇄 영역 */}
      {codes.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-end justify-between gap-3 border-b border-line pb-2 print:hidden">
            <div>
              <h2 className="flex items-baseline gap-2 text-lg font-extrabold tracking-[-0.035em]">
                인쇄 미리보기
                <span className="text-sm font-semibold text-muted-foreground">{codes.length}개 바코드</span>
              </h2>
              <p className="text-xs text-muted-foreground">
                인쇄 시 5×3cm 크기로 출력됩니다. 테두리선을 따라 잘라 6×4cm 스티커에 붙이세요.
              </p>
            </div>
            <Button variant="ghost" size="sm" className="shrink-0" onClick={clearAll}>
              <Trash2 className="size-4" />
              비우기
            </Button>
          </div>
          <div className="barcode-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {codes.map((code, i) => (
              <div
                key={`${code}-${i}`}
                className="barcode-label flex flex-col items-center justify-center gap-2 rounded-lg border bg-white p-3"
                style={{ minHeight: "180px" }}
              >
                {labelLogo && <img src={labelLogo} alt="" className="h-12 object-contain" />}
                <BarcodeSvg value={code} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
