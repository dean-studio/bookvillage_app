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
import { Search, Plus, Package, Loader2, ImagePlus } from "lucide-react";
import {
  getMarketItems,
  createMarketItem,
  updateMarketItemStatus,
} from "@/app/actions/market";
import { uploadMarketImage } from "@/lib/storage";

type ApiStatus = "on_sale" | "reserved" | "sold";
type FilterStatus = ApiStatus | "all";

const STATUS_LABEL: Record<ApiStatus, string> = {
  on_sale: "판매중",
  reserved: "예약중",
  sold: "판매완료",
};

// 판매중 = 세이지, 예약중 = 라일락, 판매완료 = 회색
const STATUS_VARIANT: Record<ApiStatus, "success" | "pending" | "muted"> = {
  on_sale: "success",
  reserved: "pending",
  sold: "muted",
};

type MarketItemWithProfile = {
  id: string;
  user_id: string;
  title: string;
  description: string;
  price: number;
  images: unknown;
  status: ApiStatus;
  created_at: string;
  updated_at: string;
  profiles: { name: string; dong_ho: string } | null;
};

export default function MarketPage() {
  const [items, setItems] = useState<MarketItemWithProfile[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterStatus>("all");
  const [selectedItem, setSelectedItem] = useState<MarketItemWithProfile | null>(null);
  const [showWriteForm, setShowWriteForm] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [isLoading, setIsLoading] = useState(true);

  // 글쓰기 폼 상태
  const [formTitle, setFormTitle] = useState("");
  const [formPrice, setFormPrice] = useState("");
  const [formDesc, setFormDesc] = useState("");
  const [formImages, setFormImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function loadItems() {
    setIsLoading(true);
    const result = await getMarketItems({
      status: filter === "all" ? undefined : filter,
    });
    setItems(result.items as MarketItemWithProfile[]);
    setIsLoading(false);
  }

  useEffect(() => {
    loadItems();
  }, [filter]);

  const filteredItems = search
    ? items.filter((item) =>
        item.title.toLowerCase().includes(search.toLowerCase())
      )
    : items;

  function formatPrice(price: number) {
    return price.toLocaleString("ko-KR") + "원";
  }

  function getImages(images: unknown): string[] {
    if (Array.isArray(images)) return images.filter((i) => typeof i === "string");
    return [];
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setUploading(true);
    const urls: string[] = [];
    for (const file of Array.from(files)) {
      const url = await uploadMarketImage(file);
      if (url) urls.push(url);
    }
    setFormImages((prev) => [...prev, ...urls]);
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleSubmit() {
    if (!formTitle || !formPrice || !formDesc) {
      setFormError("모든 항목을 입력해주세요.");
      return;
    }

    setFormError(null);
    const formData = new FormData();
    formData.set("title", formTitle);
    formData.set("price", formPrice);
    formData.set("description", formDesc);
    formImages.forEach((url) => formData.append("images", url));

    startTransition(async () => {
      const result = await createMarketItem(formData);
      if (result.success) {
        setShowWriteForm(false);
        setFormTitle("");
        setFormPrice("");
        setFormDesc("");
        setFormImages([]);
        loadItems();
      } else {
        setFormError(result.error ?? "등록에 실패했습니다.");
      }
    });
  }

  function handleStatusChange(itemId: string, newStatus: ApiStatus) {
    startTransition(async () => {
      const result = await updateMarketItemStatus(itemId, newStatus);
      if (result.success) {
        setSelectedItem(null);
        loadItems();
      }
    });
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <header className="shrink-0 border-b border-line bg-background px-[clamp(1rem,3vw,2rem)] py-[1.5vh]">
        <div className="mb-[1vh] flex items-center justify-between gap-3">
          <h1 className="text-[clamp(1.5rem,4vw,2.5rem)] font-extrabold tracking-[-0.045em]">중고장터</h1>
          <Button className="h-11 px-4 text-base font-semibold" onClick={() => setShowWriteForm(true)}>
            <Plus className="size-5" />
            글쓰기
          </Button>
        </div>
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="물품명으로 검색"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-12 pl-11 !text-[1.05rem]"
          />
        </div>
        <div className="mt-[1vh] flex gap-2 overflow-x-auto">
          {(["all", "on_sale", "reserved", "sold"] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={filter === s}
              className="chip min-h-10 shrink-0 text-[0.95rem]"
              onClick={() => setFilter(s)}
            >
              {s === "all" ? "전체" : STATUS_LABEL[s]}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 overflow-y-auto px-[clamp(1rem,3vw,2rem)] py-[1vh]">
        {isLoading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="empty mt-[2vh] py-[7vh]">
            <Package className="size-10" strokeWidth={1.5} />
            <p className="text-[1.05rem] font-semibold text-foreground">
              {search ? "검색 결과가 없습니다" : "등록된 중고 물품이 없습니다"}
            </p>
          </div>
        ) : (
          <ul className="md:grid md:grid-cols-2 md:gap-x-[clamp(1.5rem,3vw,3rem)]">
            {filteredItems.map((item) => {
              const imgs = getImages(item.images);
              return (
                <li key={item.id} className="border-b border-hairline">
                  <button
                    type="button"
                    className="flex w-full gap-3.5 py-3.5 text-left transition-colors active:bg-accent"
                    onClick={() => setSelectedItem(item)}
                  >
                    <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-secondary">
                      {imgs.length > 0 ? (
                        <img
                          src={imgs[0]}
                          alt={item.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Package className="size-8 text-muted-foreground" strokeWidth={1.5} />
                      )}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <p className="truncate text-[1.1rem] font-bold tracking-[-0.02em]">{item.title}</p>
                      <p className="text-sm text-muted-foreground">
                        {item.profiles?.dong_ho ?? ""}
                      </p>
                      <div className="mt-auto flex items-center justify-between gap-2">
                        <p className="text-[1.15rem] font-extrabold">
                          {formatPrice(item.price)}
                        </p>
                        <Badge variant={STATUS_VARIANT[item.status]}>
                          {STATUS_LABEL[item.status]}
                        </Badge>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </main>

      {/* 물품 상세 모달 */}
      <Dialog
        open={!!selectedItem}
        onOpenChange={(open) => !open && setSelectedItem(null)}
      >
        {selectedItem && (
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{selectedItem.title}</DialogTitle>
            </DialogHeader>
            <div className="mt-2 space-y-4">
              {(() => {
                const imgs = getImages(selectedItem.images);
                return imgs.length > 0 ? (
                  <div className="h-48 w-full overflow-hidden rounded-lg border border-line">
                    <img
                      src={imgs[0]}
                      alt={selectedItem.title}
                      className="h-full w-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="flex h-48 w-full items-center justify-center rounded-lg border border-line bg-secondary">
                    <Package className="size-16 text-muted-foreground" strokeWidth={1.5} />
                  </div>
                );
              })()}
              <div className="flex items-center justify-between">
                <p className="text-2xl font-extrabold tracking-[-0.03em]">
                  {formatPrice(selectedItem.price)}
                </p>
                <Badge variant={STATUS_VARIANT[selectedItem.status]}>
                  {STATUS_LABEL[selectedItem.status]}
                </Badge>
              </div>
              <p className="text-base leading-relaxed">
                {selectedItem.description}
              </p>
              <div className="border-t border-hairline pt-3 text-sm text-muted-foreground">
                <p>
                  판매자: {selectedItem.profiles?.name ?? "알 수 없음"} ({selectedItem.profiles?.dong_ho ?? ""})
                </p>
                <p>등록일: {new Date(selectedItem.created_at).toLocaleDateString("ko-KR")}</p>
              </div>
              {/* 상태 변경 버튼 */}
              {selectedItem.status === "on_sale" && (
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    className="h-12 flex-1"
                    onClick={() => handleStatusChange(selectedItem.id, "reserved")}
                    disabled={isPending}
                  >
                    예약중으로 변경
                  </Button>
                  <Button
                    variant="outline"
                    className="h-12 flex-1"
                    onClick={() => handleStatusChange(selectedItem.id, "sold")}
                    disabled={isPending}
                  >
                    판매완료
                  </Button>
                </div>
              )}
              {selectedItem.status === "reserved" && (
                <div className="flex gap-2">
                  <Button
                    variant="default"
                    className="h-12 flex-1"
                    onClick={() => handleStatusChange(selectedItem.id, "on_sale")}
                    disabled={isPending}
                  >
                    판매중으로 변경
                  </Button>
                  <Button
                    variant="outline"
                    className="h-12 flex-1"
                    onClick={() => handleStatusChange(selectedItem.id, "sold")}
                    disabled={isPending}
                  >
                    판매완료
                  </Button>
                </div>
              )}
            </div>
          </DialogContent>
        )}
      </Dialog>

      {/* 글쓰기 모달 */}
      <Dialog open={showWriteForm} onOpenChange={setShowWriteForm}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>물품 등록</DialogTitle>
          </DialogHeader>
          <div className="mt-2 space-y-4">
            {formError && (
              <p className="tone-danger rounded-lg px-3 py-2 text-sm font-semibold">{formError}</p>
            )}
            <div>
              <label className="field-label">제목</label>
              <Input
                placeholder="물품 제목을 입력하세요"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                className="h-12"
              />
            </div>
            <div>
              <label className="field-label">가격</label>
              <Input
                placeholder="가격 (원)"
                type="number"
                value={formPrice}
                onChange={(e) => setFormPrice(e.target.value)}
                className="h-12"
              />
            </div>
            <div>
              <label className="field-label">설명</label>
              <textarea
                placeholder="물품 설명을 입력하세요"
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
                className="min-h-24 w-full rounded-lg border border-input bg-card px-3 py-2 text-base outline-none placeholder:text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-brand"
              />
            </div>
            <div>
              <label className="field-label">사진</label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleImageUpload}
                className="hidden"
              />
              {formImages.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-2">
                  {formImages.map((url, i) => (
                    <div key={i} className="relative size-20 overflow-hidden rounded-lg border border-line">
                      <img src={url} alt="" className="h-full w-full object-cover" />
                      <button
                        type="button"
                        className="absolute right-0.5 top-0.5 flex size-6 items-center justify-center rounded-full border border-line bg-primary"
                        onClick={() => setFormImages((prev) => prev.filter((_, j) => j !== i))}
                      >
                        <span className="text-xs text-primary-foreground">✕</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="w-full rounded-[14px] border border-dashed border-panel-border bg-secondary p-7 text-center text-sm font-medium transition-colors hover:border-line"
              >
                {uploading ? (
                  <span className="flex items-center justify-center gap-2">
                    <Loader2 className="size-4 animate-spin" /> 업로드 중...
                  </span>
                ) : (
                  <span className="flex items-center justify-center gap-2">
                    <ImagePlus className="size-4" /> 터치하여 사진 추가
                  </span>
                )}
              </button>
            </div>
            <Button
              size="lg"
              className="w-full"
              onClick={handleSubmit}
              disabled={isPending || uploading}
            >
              {isPending ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="size-4 animate-spin" /> 등록 중...
                </span>
              ) : (
                "등록하기"
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
