"use client";

// 청구기호 입력 칸·표시. 설정 call_number_scheme 이 'lcc' | 'kdc' 일 때만 그린다.
// 꺼져 있으면(키 없음 포함) 부르는 쪽에서 렌더하지 않고 FormData 에도 call_number 키를 넣지 않는다.

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { getPublicSettings } from "@/app/actions/settings";
import { CALL_NUMBER_MAX, callNumberScheme, type CallNumberScheme } from "@/lib/call-number";
import { cn } from "@/lib/utils";

/** 설정 call_number_scheme. 불러오기 전·실패·사용 안 함이면 null (= 청구기호 화면 없음, 기존과 같음) */
export function useCallNumberScheme(): CallNumberScheme | null {
  const [scheme, setScheme] = useState<CallNumberScheme | null>(null);
  useEffect(() => {
    let alive = true;
    getPublicSettings()
      .then((s) => {
        if (alive) setScheme(callNumberScheme(s.call_number_scheme));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return scheme;
}

/** 청구기호를 켠 사이트에서만 FormData 에 넣는다 (빈 값 = 지우기) */
export function appendCallNumber(formData: FormData, scheme: CallNumberScheme | null, value: string) {
  if (scheme) formData.set("call_number", value);
}

export function CallNumberInput({
  value,
  onChange,
  scheme,
  inputClassName = "h-10",
  hint,
}: {
  value: string;
  onChange: (next: string) => void;
  scheme: CallNumberScheme;
  inputClassName?: string;
  /** 칸 아래 작은 안내 (예: 'Open Library 에서 가져옴') */
  hint?: string;
}) {
  return (
    <div className="space-y-1">
      <label className="field-label">청구기호</label>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={CALL_NUMBER_MAX}
        placeholder={scheme === "lcc" ? "예: BT303.2 .B36 2006" : "예: 813.7 김75ㅎ"}
        autoCapitalize={scheme === "lcc" ? "characters" : "off"}
        autoCorrect="off"
        spellCheck={false}
        className={cn("font-mono", inputClassName)}
      />
      <p className="text-xs text-muted-foreground">
        {hint ??
          (scheme === "lcc"
            ? "ISBN으로 찾을 때 미국 도서관 목록에 LC 분류가 있으면 자동으로 채워집니다. 없으면 직접 넣어 주세요."
            : "띄어쓴 곳마다 라벨에서 한 줄로 나뉩니다.")}
      </p>
    </div>
  );
}

/** 'BT303.2 .B36 2006' 표시. 값이 없으면 아무것도 그리지 않는다 (scheme 확인은 부르는 쪽에서) */
export function CallNumberBadge({ value, className = "" }: { value: string | null | undefined; className?: string }) {
  if (!value) return null;
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center rounded-md border border-line bg-white px-1.5 py-0.5 font-mono text-xs font-semibold tracking-tight text-black",
        className
      )}
    >
      {value}
    </span>
  );
}
