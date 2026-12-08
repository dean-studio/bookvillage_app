"use client";

// 설정 화면(manage/**)끼리 같이 쓰는 화면용 작은 부품. 데이터·저장 로직은 각 화면에 그대로 있다.
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, CheckCircle2, AlertCircle, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** 설정 화면 머리: "← 관리" + 굵은 제목 + 한 줄 설명 + 검정 가로선 */
export function ManageHead({
  title,
  desc,
  busy,
  children,
}: {
  title: string;
  desc?: ReactNode;
  busy?: boolean;
  children?: ReactNode;
}) {
  const router = useRouter();
  return (
    <div className="page-head">
      <div className="min-w-0">
        <button
          type="button"
          onClick={() => router.push("/admin/manage")}
          className="icon-btn mb-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          관리
        </button>
        <div className="flex items-center gap-3">
          <h1 className="page-title">{title}</h1>
          {busy && <Loader2 className="size-5 animate-spin text-muted-foreground" />}
        </div>
        {desc && <p className="page-desc">{desc}</p>}
      </div>
      {children}
    </div>
  );
}

export function LoadingBlock({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center justify-center py-10", className)}>
      <Loader2 className="size-5 animate-spin text-muted-foreground" />
    </div>
  );
}

/** 저장 결과 한 줄 (성공 = 초록 글자, 오류 = 빨강 글자) */
export function SaveNote({
  type,
  text,
  className,
}: {
  type: "success" | "error";
  text: string;
  className?: string;
}) {
  return (
    <p
      role="status"
      className={cn(
        "flex items-center gap-1.5 text-sm font-semibold",
        type === "success" ? "text-ink-ok" : "text-ink-danger",
        className,
      )}
    >
      {type === "success" ? (
        <CheckCircle2 className="size-4 shrink-0" />
      ) : (
        <AlertCircle className="size-4 shrink-0" />
      )}
      {text}
    </p>
  );
}

/** 설정 한 줄: 왼쪽 이름표·설명, 오른쪽 입력칸 + 저장 */
export function SettingRow({
  label,
  hint,
  children,
  onSave,
  saving,
  disabled,
  note,
  wide,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  onSave?: () => void;
  saving?: boolean;
  disabled?: boolean;
  note?: ReactNode;
  /** 긴 글 입력칸: 이름표 아래 줄에 입력칸을 넓게 둔다 */
  wide?: boolean;
}) {
  return (
    <div className="border-b border-hairline py-4 first:pt-0 last:border-b-0 last:pb-0">
      <div
        className={cn(
          "flex flex-col gap-3",
          !wide && "sm:flex-row sm:items-center sm:justify-between sm:gap-6",
        )}
      >
        <div className="min-w-0">
          <p className="font-semibold">{label}</p>
          {hint && <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}
        </div>
        <div className={cn("flex items-center gap-2", !wide && "shrink-0")}>
          {children}
          {onSave && (
            <Button variant="outline" onClick={onSave} disabled={disabled} className="shrink-0">
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              저장
            </Button>
          )}
        </div>
      </div>
      {note && <div className="mt-2">{note}</div>}
    </div>
  );
}

/** 켜고 끄는 스위치: 켜짐 = 강조색 + 검정 테두리 */
export function Toggle({
  on,
  disabled,
  onToggle,
  label,
}: {
  on: boolean;
  disabled?: boolean;
  onToggle: () => void;
  label?: string;
}) {
  return (
    <span className="inline-flex shrink-0 items-center gap-2">
      <span className={cn("text-sm font-semibold", on ? "text-foreground" : "text-muted-foreground")}>
        {on ? "켜짐" : "꺼짐"}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        onClick={onToggle}
        disabled={disabled}
        className={cn(
          "icon-btn relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border border-line transition-colors disabled:opacity-50",
          on ? "bg-brand" : "bg-secondary",
        )}
      >
        <span
          className={cn(
            "inline-block size-6 rounded-full border border-line bg-card transition-transform",
            on ? "translate-x-[1.7rem]" : "translate-x-[0.2rem]",
          )}
        />
      </button>
    </span>
  );
}

/** 고르는 타일: 고른 것 = 연한 강조색 + 굵은 검정 테두리 + 체크 */
export function ChoiceTile({
  selected,
  disabled,
  onClick,
  icon: Icon,
  label,
  desc,
  extra,
}: {
  selected: boolean;
  disabled?: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  label: string;
  desc: string;
  extra?: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        "sheet relative flex h-full w-full items-start gap-3 !p-4 text-left transition-colors",
        selected ? "border-[1.5px] bg-accent" : "hover:bg-secondary",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <span
        className={cn(
          "flex size-11 shrink-0 items-center justify-center rounded-full border border-line",
          selected ? "bg-brand text-brand-foreground" : "bg-card",
        )}
      >
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block pr-7 text-[1.05rem] font-bold tracking-[-0.02em]">{label}</span>
        <span className="mt-0.5 block text-sm font-normal text-muted-foreground">{desc}</span>
        {extra}
      </span>
      {selected && (
        <span className="absolute top-3 right-3 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Check className="size-4" strokeWidth={2.5} />
        </span>
      )}
    </button>
  );
}
