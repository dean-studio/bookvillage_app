"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  FolderOpen, Upload, Download, Trash2, Loader2, FileText, FileSpreadsheet, FileImage, File as FileIcon, Pencil, Check, X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  getAdminFiles,
  createAdminFileUpload,
  saveAdminFile,
  getAdminFileDownloadUrl,
  updateAdminFileMemo,
  deleteAdminFile,
} from "@/app/actions/admin-files";

type AdminFile = Awaited<ReturnType<typeof getAdminFiles>>[number];

const ACCEPT = ".pdf,.hwp,.hwpx,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png,.txt";

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

// 파일 종류는 색 대신 확장자 꼬리표로 알린다 (아이콘 모양 + 글자)
function FileTypeIcon({ name }: { name: string }) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  let Icon = FileIcon;
  if (["xls", "xlsx"].includes(ext)) Icon = FileSpreadsheet;
  else if (["jpg", "jpeg", "png"].includes(ext)) Icon = FileImage;
  else if (["pdf", "hwp", "hwpx", "doc", "docx"].includes(ext)) Icon = FileText;
  return (
    <span className="relative flex size-11 shrink-0 items-center justify-center rounded-lg border border-line bg-brand-soft">
      <Icon className="size-5" />
      {ext && ext.length <= 4 && (
        <span className="absolute -right-1.5 -bottom-1.5 rounded border border-line bg-card px-1 text-[10px] leading-4 font-bold uppercase">
          {ext}
        </span>
      )}
    </span>
  );
}

export default function AdminFilesPage() {
  const [files, setFiles] = useState<AdminFile[] | null>(null);
  const [picked, setPicked] = useState<File[]>([]);
  const [memo, setMemo] = useState("");
  const [uploading, setUploading] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [editMemo, setEditMemo] = useState("");
  const [inputKey, setInputKey] = useState(0);

  function reload() {
    getAdminFiles().then(setFiles);
  }

  useEffect(() => {
    reload();
  }, []);

  async function handleUpload() {
    if (picked.length === 0) return;
    setMessage(null);
    const supabase = createClient();
    let ok = 0;
    for (const [i, file] of picked.entries()) {
      setUploading(`${i + 1}/${picked.length} ${file.name}`);
      const prep = await createAdminFileUpload(file.name, file.size);
      if (!prep.success || !prep.data) {
        setMessage({ type: "error", text: `${file.name}: ${prep.error}` });
        continue;
      }
      const { error } = await supabase.storage
        .from("admin-files")
        .uploadToSignedUrl(prep.data.path, prep.data.token, file, { contentType: file.type || undefined });
      if (error) {
        setMessage({ type: "error", text: `${file.name}: 업로드에 실패했어요.` });
        continue;
      }
      const saved = await saveAdminFile({ path: prep.data.path, name: file.name, size: file.size, mime: file.type, memo });
      if (saved.success) ok++;
      else setMessage({ type: "error", text: `${file.name}: ${saved.error}` });
    }
    setUploading(null);
    if (ok > 0) {
      setMessage({ type: "ok", text: `${ok}개 파일을 올렸어요.` });
      setPicked([]);
      setMemo("");
      setInputKey((k) => k + 1); // 파일 선택칸 비우기
      reload();
    }
  }

  async function handleDownload(f: AdminFile) {
    setBusyId(f.id);
    const res = await getAdminFileDownloadUrl(f.id);
    setBusyId(null);
    if (res.success && res.data) window.location.assign(res.data.url);
    else setMessage({ type: "error", text: res.error ?? "내려받기에 실패했어요." });
  }

  async function handleDelete(f: AdminFile) {
    setBusyId(f.id);
    const res = await deleteAdminFile(f.id);
    setBusyId(null);
    setConfirmId(null);
    if (res.success) setFiles((prev) => (prev ?? []).filter((x) => x.id !== f.id));
    else setMessage({ type: "error", text: res.error ?? "삭제에 실패했어요." });
  }

  async function handleSaveMemo(f: AdminFile) {
    setBusyId(f.id);
    const res = await updateAdminFileMemo(f.id, editMemo);
    setBusyId(null);
    if (res.success) {
      setFiles((prev) => (prev ?? []).map((x) => (x.id === f.id ? { ...x, memo: editMemo.trim() || null } : x)));
      setEditId(null);
    } else setMessage({ type: "error", text: res.error ?? "메모 저장에 실패했어요." });
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="page-title">자료실</h1>
            {files && <Badge variant="secondary">{files.length}개</Badge>}
          </div>
          <p className="page-desc">
            인쇄할 파일을 미리 올려 두고, 도서관 PC에서 내려받아 한글·PDF 프로그램으로 인쇄하세요.
          </p>
        </div>
      </div>

      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_24rem]">
        {/* 목록 */}
        <section className="min-w-0">
          <h2 className="section-title">파일 목록</h2>
          {!files ? (
            <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
          ) : files.length === 0 ? (
            <div className="empty mt-4">
              <FolderOpen className="size-8" strokeWidth={1.5} />
              <p className="font-semibold text-foreground">아직 올린 파일이 없어요.</p>
            </div>
          ) : (
            <ul>
              {files.map((f) => (
                <li key={f.id} className="flex flex-col gap-3 border-b border-hairline py-4 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-start gap-4">
                    <FileTypeIcon name={f.name} />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold break-all">{f.name}</p>
                      {editId === f.id ? (
                        <div className="mt-1 flex gap-1">
                          <Input
                            value={editMemo}
                            maxLength={300}
                            onChange={(e) => setEditMemo(e.target.value)}
                            className="text-sm"
                            autoFocus
                          />
                          <Button size="icon" variant="outline" className="icon-btn size-11 shrink-0" onClick={() => handleSaveMemo(f)} disabled={busyId === f.id} aria-label="메모 저장">
                            <Check className="size-4" />
                          </Button>
                          <Button size="icon" variant="ghost" className="icon-btn size-11 shrink-0" onClick={() => setEditId(null)} aria-label="취소">
                            <X className="size-4" />
                          </Button>
                        </div>
                      ) : (
                        <button
                          onClick={() => { setEditId(f.id); setEditMemo(f.memo ?? ""); }}
                          className="icon-btn mt-0.5 inline-flex min-h-8 items-center gap-1.5 text-left text-sm text-muted-foreground hover:text-foreground"
                        >
                          {f.memo ? <span className="break-all whitespace-pre-wrap">{f.memo}</span> : <span>메모 없음</span>}
                          <Pencil className="size-3.5 shrink-0" />
                        </button>
                      )}
                      <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                        {formatSize(f.size)} · {new Date(f.created_at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" })}
                        {f.uploader && ` · ${f.uploader}`}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 pl-[3.75rem] sm:justify-end sm:pl-0">
                    {confirmId === f.id ? (
                      <>
                        <span className="self-center text-sm font-semibold text-ink-danger">삭제할까요?</span>
                        <Button size="sm" variant="destructive" onClick={() => handleDelete(f)} disabled={busyId === f.id}>
                          {busyId === f.id && <Loader2 className="size-4 animate-spin" />}삭제
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setConfirmId(null)}>취소</Button>
                      </>
                    ) : (
                      <>
                        <Button size="sm" variant="outline" onClick={() => handleDownload(f)} disabled={busyId === f.id}>
                          {busyId === f.id ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
                          내려받기
                        </Button>
                        <Button size="icon" variant="ghost" className="icon-btn size-11 hover:bg-pastel-pink" onClick={() => setConfirmId(f.id)} aria-label="삭제">
                          <Trash2 className="size-4" />
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 올리기 */}
        <section className="panel order-first space-y-3 p-4 xl:order-none">
          <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-[-0.035em]">
            <Upload className="size-5" />
            파일 올리기
          </h2>
          <label
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              setPicked(Array.from(e.dataTransfer.files));
            }}
            className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-[14px] border border-dashed p-6 text-center transition-colors ${
              dragOver ? "border-line bg-accent" : "border-line bg-card hover:bg-accent"
            }`}
          >
            <Upload className="size-7" strokeWidth={1.75} />
            <span className="font-semibold">파일을 끌어다 놓거나 눌러서 고르세요</span>
            <span className="text-sm text-muted-foreground">PDF · 한글(hwp, hwpx) · 워드 · 엑셀 · 파워포인트 · 이미지, 파일당 50MB까지</span>
            <input
              key={inputKey}
              type="file"
              multiple
              accept={ACCEPT}
              className="sr-only"
              onChange={(e) => setPicked(Array.from(e.target.files ?? []))}
            />
          </label>

          {picked.length > 0 && (
            <ul className="sheet px-3 text-sm">
              {picked.map((f) => (
                <li key={f.name + f.size} className="list-row">
                  <span className="min-w-0 flex-1 truncate font-semibold">{f.name}</span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">{formatSize(f.size)}</span>
                </li>
              ))}
            </ul>
          )}

          <Input
            placeholder="메모 (선택) 예: 10월 책장 라벨, A4 2장"
            value={memo}
            maxLength={300}
            onChange={(e) => setMemo(e.target.value)}
          />
          <Button size="lg" className="w-full" onClick={handleUpload} disabled={picked.length === 0 || !!uploading}>
            {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
            {picked.length > 1 ? `${picked.length}개 올리기` : "올리기"}
          </Button>
          {uploading && <p className="text-sm text-muted-foreground">올리는 중… {uploading}</p>}
          {message && (
            <p className={`text-sm font-semibold ${message.type === "ok" ? "text-ink-ok" : "text-ink-danger"}`}>{message.text}</p>
          )}
        </section>
      </div>
    </div>
  );
}
