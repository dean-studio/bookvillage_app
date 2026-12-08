"use client";

import { useState, useEffect, useTransition, useRef } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Megaphone, Plus, Loader2, Pencil, Trash2, X, Camera, ImageIcon } from "lucide-react";
import { getAllNotices, createNotice, updateNotice, deleteNotice, type Notice } from "@/app/actions/notices";
import { uploadNoticeImage } from "@/lib/storage";

const todayKST = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });
const shortDate = (d: string) => { const [, m, day] = d.split("-"); return `${Number(m)}/${Number(day)}`; };

// 게시 기간 기준 상태 (기간이 없으면 표시 안 함)
function periodStatus(n: Notice): { label: string; variant: "pending" | "muted" | "success" } | null {
  if (!n.starts_on && !n.ends_on) return null;
  const today = todayKST();
  const range = `${n.starts_on ? shortDate(n.starts_on) : ""} ~ ${n.ends_on ? shortDate(n.ends_on) : ""}`;
  if (n.starts_on && today < n.starts_on) return { label: `게시 예정 · ${range}`, variant: "pending" };
  if (n.ends_on && today > n.ends_on) return { label: `게시 끝 · ${range}`, variant: "muted" };
  return { label: `게시 중 · ${range}`, variant: "success" };
}

export default function AdminNoticesPage() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [loading, setLoading] = useState(true);

  const [editing, setEditing] = useState<Notice | null>(null); // 수정 대상
  const [dialogOpen, setDialogOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState("");
  const [isSaving, startSave] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const [deleteTarget, setDeleteTarget] = useState<Notice | null>(null);
  const [isDeleting, startDelete] = useTransition();

  function load() {
    setLoading(true);
    getAllNotices().then((data) => { setNotices(data); setLoading(false); });
  }
  useEffect(() => { load(); }, []);

  function openCreate() {
    setEditing(null);
    setTitle(""); setContent(""); setImageUrl(""); setStartsOn(""); setEndsOn(""); setError("");
    setDialogOpen(true);
  }
  function openEdit(n: Notice) {
    setEditing(n);
    setTitle(n.title); setContent(n.content); setImageUrl(n.image_url || ""); setStartsOn(n.starts_on || ""); setEndsOn(n.ends_on || ""); setError("");
    setDialogOpen(true);
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    try {
      const url = await uploadNoticeImage(file);
      if (url) setImageUrl(url);
      else setError("이미지 업로드에 실패했습니다.");
    } finally {
      setIsUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function handleSave() {
    if (!title.trim()) { setError("제목을 입력해주세요."); return; }
    if (startsOn && endsOn && endsOn < startsOn) { setError("종료일이 시작일보다 빠릅니다."); return; }
    setError("");
    startSave(async () => {
      const fd = new FormData();
      fd.set("title", title);
      fd.set("content", content);
      fd.set("image_url", imageUrl);
      fd.set("starts_on", startsOn);
      fd.set("ends_on", endsOn);
      const result = editing ? await updateNotice(editing.id, fd) : await createNotice(fd);
      if (!result.success) { setError(result.error || "저장 실패"); return; }
      setDialogOpen(false);
      load();
    });
  }

  function handleDelete() {
    if (!deleteTarget) return;
    startDelete(async () => {
      await deleteNotice(deleteTarget.id);
      setDeleteTarget(null);
      load();
    });
  }

  return (
    <div>
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleUpload} />

      <div className="page-head">
        <div className="flex items-center gap-3">
          <h1 className="page-title">공지사항</h1>
          {notices.length > 0 && <Badge variant="secondary">{notices.length}</Badge>}
        </div>
        <Button onClick={openCreate}>
          <Plus className="size-4" />
          공지 작성
        </Button>
      </div>

      <h2 className="sr-only">공지 목록</h2>
      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
      ) : notices.length === 0 ? (
        <div className="empty">
          <Megaphone className="size-8" strokeWidth={1.5} />
          <p className="font-semibold text-foreground">등록된 공지가 없습니다.</p>
        </div>
      ) : (
        <div className="sheet max-w-5xl px-4">
          {notices.map((n) => {
            const st = periodStatus(n);
            return (
              <div key={n.id} className="list-row items-start gap-3 py-4 sm:items-center">
                {n.image_url ? (
                  <img src={n.image_url} alt="" className="size-16 shrink-0 rounded-lg border border-line bg-secondary object-cover" />
                ) : (
                  <div className="flex size-16 shrink-0 items-center justify-center rounded-lg border border-panel-border bg-secondary">
                    <ImageIcon className="size-5 text-muted-foreground" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-1 text-[1.05rem] font-bold tracking-[-0.02em]">{n.title}</p>
                  <p className="line-clamp-1 text-sm text-muted-foreground">{n.content}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <p className="text-xs text-muted-foreground tabular-nums">{new Date(n.created_at).toLocaleDateString("ko-KR")}</p>
                    {st && <Badge variant={st.variant}>{st.label}</Badge>}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
                  <Button variant="ghost" size="icon" className="icon-btn size-11" aria-label="수정" onClick={() => openEdit(n)}>
                    <Pencil className="size-4" />
                  </Button>
                  <Button variant="ghost" size="icon" className="icon-btn size-11 hover:bg-pastel-pink" aria-label="삭제" onClick={() => setDeleteTarget(n)}>
                    <Trash2 className="size-4 text-ink-danger" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 작성/수정 다이얼로그 */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-xl">{editing ? "공지 수정" : "공지 작성"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="field-label">제목 *</label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="공지 제목" className="h-11" />
            </div>
            <div>
              <label className="field-label">내용</label>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="공지 내용"
                className="min-h-32 w-full rounded-lg border border-input bg-card px-3 py-2 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-brand"
              />
            </div>
            <div>
              <label className="field-label">게시 기간 (선택)</label>
              <div className="flex items-center gap-2">
                <Input type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} className="h-11 min-w-0 flex-1" aria-label="시작일" />
                <span className="text-muted-foreground">~</span>
                <Input type="date" value={endsOn} min={startsOn || undefined} onChange={(e) => setEndsOn(e.target.value)} className="h-11 min-w-0 flex-1" aria-label="종료일" />
              </div>
              <p className="mt-1.5 text-sm text-muted-foreground">
                이 기간에만 주민 화면(공지 목록·팝업)에 보여요. 두 날짜 모두 포함이고, 비워 두면 제한 없이 계속 보여요.
              </p>
            </div>
            <div>
              <label className="field-label">이미지 (선택)</label>
              {imageUrl ? (
                <div className="relative w-full">
                  <img src={imageUrl} alt="" className="max-h-60 w-full rounded-lg border border-line bg-secondary object-contain" />
                  <button type="button" aria-label="이미지 지우기" className="absolute top-2 right-2 flex size-9 items-center justify-center rounded-full border border-line bg-card hover:bg-accent" onClick={() => setImageUrl("")}>
                    <X className="size-4" />
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => fileRef.current?.click()} disabled={isUploading}
                  className="flex h-24 w-full flex-col items-center justify-center gap-1 rounded-[14px] border border-dashed border-panel-border bg-panel transition-colors hover:border-line hover:bg-accent">
                  {isUploading ? <Loader2 className="size-5 animate-spin text-muted-foreground" /> : (<><Camera className="size-5" /><span className="text-sm text-muted-foreground">이미지 추가 (최대 폭 1000px로 자동 조정)</span></>)}
                </button>
              )}
            </div>
            {error && <p className="text-sm font-semibold text-ink-danger">{error}</p>}
            <div className="flex gap-3">
              <Button variant="outline" size="lg" className="flex-1" onClick={() => setDialogOpen(false)} disabled={isSaving}>취소</Button>
              <Button size="lg" className="flex-1" onClick={handleSave} disabled={isSaving || !title.trim()}>
                {isSaving ? <Loader2 className="size-4 animate-spin" /> : null}{editing ? "수정" : "등록"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* 삭제 확인 */}
      <Dialog open={!!deleteTarget} onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-xl">공지 삭제</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground">&quot;{deleteTarget?.title}&quot;을(를) 삭제하시겠습니까?</p>
          <div className="flex gap-3">
            <Button variant="outline" size="lg" className="flex-1" onClick={() => setDeleteTarget(null)} disabled={isDeleting}>취소</Button>
            <Button variant="destructive" size="lg" className="flex-1" onClick={handleDelete} disabled={isDeleting}>
              {isDeleting ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}삭제
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
