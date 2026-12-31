"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X, LogOut, LayoutDashboard, BookPlus, BookCheck, BookDown, Settings, Trash2, AlertTriangle, Library, Users, Trophy, ClipboardCheck, Barcode, UserCircle, Megaphone, Sticker, FileText, UserPlus, CalendarRange, Newspaper, Receipt, UserRound, QrCode, ArrowRightLeft, FolderOpen, Archive, Layers, School, FileSpreadsheet, GraduationCap, Tags, ShoppingCart, Hash, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { adminSignOut, getCurrentUser } from "@/app/actions/auth";
import { getPublicSettings } from "@/app/actions/settings";
import { cn } from "@/lib/utils";
import { isAcademy, isFlagOn } from "@/lib/site-mode";
import { callNumberScheme } from "@/lib/call-number";

type NavItem = { type?: "link"; href: string; label: string; icon: typeof LayoutDashboard; exact?: boolean } | { type: "divider" };

const navItems: NavItem[] = [
  { href: "/admin", label: "대시보드", icon: LayoutDashboard, exact: true },
  { type: "divider" },
  { href: "/admin/residents", label: "회원 목록", icon: Users },
  { href: "/admin/rankings", label: "랭킹", icon: Trophy },
  { href: "/admin/reports", label: "독서록", icon: FileText },
  { type: "divider" },
  { href: "/admin/books", label: "전체 도서", icon: Library, exact: true },
  { href: "/admin/books/locate", label: "책 위치 찾기", icon: MapPin },
  { href: "/admin/books/series", label: "시리즈 목록", icon: Layers },
  { href: "/admin/rentals", label: "대여중 도서", icon: BookCheck, exact: true },
  { href: "/admin/rentals/period", label: "기간별 대여", icon: CalendarRange },
  { href: "/admin/books/new", label: "도서 등록", icon: BookPlus },
  { href: "/admin/books/move", label: "책장 이동", icon: ArrowRightLeft },
  { href: "/admin/books/disposal", label: "폐기 도서", icon: Archive },
  { type: "divider" },
  { href: "/admin/checkout", label: "대출", icon: BookCheck },
  { href: "/admin/guest-checkout", label: "비회원 대출", icon: UserPlus },
  { href: "/admin/guests", label: "비회원 목록", icon: UserRound },
  { type: "divider" },
  { href: "/admin/return", label: "반납", icon: BookDown },
  { href: "/admin/returns", label: "반납 내역", icon: ClipboardCheck },
  { type: "divider" },
  { href: "/admin/overdue", label: "연체 내역", icon: AlertTriangle },
  { href: "/admin/deletions", label: "도서 삭제내역", icon: Trash2 },
  { type: "divider" },
  { href: "/admin/notices", label: "공지사항", icon: Megaphone },
  { href: "/admin/files", label: "자료실", icon: FolderOpen },
  { href: "/admin/books/barcodes", label: "바코드 생성", icon: Barcode },
  { href: "/admin/books/logo-print", label: "로고 인쇄", icon: Sticker },
  { href: "/admin/new-arrivals", label: "월별 신간", icon: Newspaper },
  { href: "/admin/receipts", label: "구매 영수증", icon: Receipt },
  { href: "/admin/manage", label: "관리", icon: Settings },
];

// QR 회원카드 운영(유치원 등) 시 회원 목록 아래에 노출
const qrCardItem: NavItem = { href: "/admin/residents/cards", label: "QR 카드 인쇄", icon: QrCode };

// 학원 모드에서만: 회원 목록(·QR 카드 인쇄) 아래 반별 현황, 도서 등록 아래 일괄 등록(·AR 정보 입력), 로고 인쇄 아래 레벨 라벨 인쇄
// AR 정보 입력·레벨 라벨 인쇄는 학원 + AR 사용(ar_enabled === 'on')일 때만
const academyClassItem: NavItem = { href: "/admin/academy/classes", label: "반별 현황", icon: School };
const academyImportItem: NavItem = { href: "/admin/academy/import", label: "일괄 등록", icon: FileSpreadsheet };
const academyArMissingItem: NavItem = { href: "/admin/academy/ar-missing", label: "AR 정보 입력", icon: GraduationCap };
const academyLabelItem: NavItem = { href: "/admin/academy/level-labels", label: "레벨 라벨 인쇄", icon: Tags };

// 책 주문(교보 검색 → 장바구니 → 구매 요청): book_order_enabled === 'on' 인 사이트만, 구매 영수증 위에
const bookOrderItem: NavItem = { href: "/admin/book-orders", label: "책 주문", icon: ShoppingCart };

// 청구기호(call_number_scheme 'lcc' | 'kdc')를 켠 사이트만: 바코드 생성 아래 청구기호 라벨 인쇄
const callLabelItem: NavItem = { href: "/admin/books/call-labels", label: "청구기호 라벨", icon: Hash };

// 서재 관리 페이지에서는 데스크톱에서도 사이드바를 접음
const COLLAPSED_PATHS = ["/admin/books/new"];

export function AdminSidebar() {
  const [open, setOpen] = useState(false);
  const [adminName, setAdminName] = useState<string>("");
  const [qrMode, setQrMode] = useState(false);
  const [academyMode, setAcademyMode] = useState(false);
  const [arMode, setArMode] = useState(false);
  const [bookOrderMode, setBookOrderMode] = useState(false);
  const [callLabelMode, setCallLabelMode] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    getCurrentUser().then((u) => {
      if (u?.name) setAdminName(u.name);
    });
    getPublicSettings().then((s) => {
      setQrMode(s.login_method === "qr");
      setAcademyMode(isAcademy(s.site_type));
      setArMode(isFlagOn(s, "ar_enabled"));
      setBookOrderMode(isFlagOn(s, "book_order_enabled"));
      setCallLabelMode(callNumberScheme(s.call_number_scheme) !== null);
    });
  }, []);

  const forceCollapsed = COLLAPSED_PATHS.some(
    (p) => pathname === p || pathname.startsWith(p + "/")
  );

  // 페이지 이동 시 드로어 닫기
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const withCallLabel = callLabelMode
    ? navItems.flatMap((item) => ("href" in item && item.href === "/admin/books/barcodes" ? [item, callLabelItem] : [item]))
    : navItems;
  const withOrder = bookOrderMode
    ? withCallLabel.flatMap((item) => ("href" in item && item.href === "/admin/receipts" ? [bookOrderItem, item] : [item]))
    : withCallLabel;
  const baseItems = qrMode
    ? withOrder.flatMap((item) => ("href" in item && item.href === "/admin/residents" ? [item, qrCardItem] : [item]))
    : withOrder;
  const classAnchor = qrMode ? "/admin/residents/cards" : "/admin/residents";
  const items = academyMode
    ? baseItems.flatMap((item) => {
        if (!("href" in item)) return [item];
        if (item.href === classAnchor) return [item, academyClassItem];
        if (item.href === "/admin/books/new") return arMode ? [item, academyImportItem, academyArMissingItem] : [item, academyImportItem];
        if (item.href === "/admin/books/logo-print") return arMode ? [item, academyLabelItem] : [item];
        return [item];
      })
    : baseItems;

  const navContent = (
    <>
      <ul className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2 py-2">
        {items.map((item, i) => {
          if (item.type === "divider") {
            return <li key={`div-${i}`} className="my-1.5 mx-4 border-t border-hairline" />;
          }
          const isActive = item.exact ? pathname === item.href : (pathname === item.href || pathname.startsWith(item.href + "/"));
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2.5 text-base tracking-[-0.02em] transition-colors",
                  isActive
                    ? "border-line bg-sidebar-accent text-sidebar-accent-foreground font-bold"
                    : "border-transparent hover:bg-secondary"
                )}
              >
                <item.icon className="size-5 shrink-0" strokeWidth={isActive ? 2.25 : 1.75} />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="shrink-0 border-t border-line p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <form action={adminSignOut}>
          <button
            type="submit"
            className="flex items-center gap-2 text-base text-muted-foreground hover:text-foreground transition-colors w-full"
          >
            <LogOut className="size-5" strokeWidth={1.75} />
            로그아웃
          </button>
        </form>
      </div>
    </>
  );

  return (
    <>
      {/* 햄버거 바: 모바일 항상 + 데스크톱에서 forceCollapsed일 때 (좁은 아이콘 바) */}
      <div
        className={cn(
          "flex items-center justify-between border-b border-line bg-background p-3 print:hidden",
          forceCollapsed
            ? "flex md:w-14 md:shrink-0 md:flex-col md:items-center md:justify-start md:border-b-0 md:border-r md:p-2 md:pt-4"
            : "flex md:hidden"
        )}
      >
        <h2 className={cn("flex items-center gap-2 text-lg font-extrabold tracking-[-0.04em]", forceCollapsed && "md:hidden")}><span className="pd" aria-hidden />관리자</h2>
        <Button variant="outline" size="icon" className="icon-btn size-11" aria-label="메뉴 열기" onClick={() => setOpen(true)}>
          <Menu className="size-5" />
        </Button>
      </div>

      {/* 오버레이 드로어 */}
      {open && (
        <div
          className={cn(
            "fixed inset-0 z-50",
            forceCollapsed ? "" : "md:hidden"
          )}
        >
          <div
            className="absolute inset-0 bg-black/45 animate-in fade-in duration-200"
            onClick={() => setOpen(false)}
          />
          <nav className="absolute left-0 top-0 h-dvh w-[17rem] max-w-[86vw] bg-background border-r border-line flex flex-col animate-in slide-in-from-left duration-200">
            <div className="shrink-0 flex items-center justify-between p-4 border-b border-line">
              <div className="flex items-center gap-2 min-w-0">
                <UserCircle className="size-5 shrink-0" strokeWidth={1.75} />
                <span className="font-extrabold text-lg tracking-[-0.04em] truncate">{adminName || "관리자"}</span>
              </div>
              <Button variant="ghost" size="icon" className="size-11" aria-label="메뉴 닫기" onClick={() => setOpen(false)}>
                <X className="size-5" />
              </Button>
            </div>
            {navContent}
          </nav>
        </div>
      )}

      {/* 데스크톱 고정 사이드바: forceCollapsed가 아닐 때만 */}
      {!forceCollapsed && (
        <nav className="hidden md:flex md:flex-col md:w-60 border-r border-line bg-sidebar text-sidebar-foreground shrink-0 print:!hidden">
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-4">
            <div className="flex items-center gap-2 min-w-0">
              <span className="pd" aria-hidden />
              <div className="min-w-0">
                <p className="font-extrabold text-[1.05rem] tracking-[-0.04em] truncate leading-tight">{adminName || "관리자"}</p>
                {adminName && <p className="text-xs text-muted-foreground leading-tight">관리자</p>}
              </div>
            </div>
            <form action={adminSignOut}>
              <button
                type="submit"
                className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors shrink-0"
              >
                <LogOut className="size-4" strokeWidth={1.75} />
                로그아웃
              </button>
            </form>
          </div>
          <ul className="flex-1 px-2 py-2">
            {items.map((item, i) => {
              if (item.type === "divider") {
                return <li key={`div-${i}`} className="my-1.5 mx-4 border-t border-hairline" />;
              }
              const isActive = item.exact ? pathname === item.href : (pathname === item.href || pathname.startsWith(item.href + "/"));
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={cn(
                      "flex min-h-11 items-center gap-2.5 rounded-lg border px-3 py-2.5 text-base tracking-[-0.02em] transition-colors",
                      isActive
                        ? "border-line bg-sidebar-accent text-sidebar-accent-foreground font-bold"
                        : "border-transparent hover:bg-secondary"
                    )}
                  >
                    <item.icon className="size-5 shrink-0" strokeWidth={isActive ? 2.25 : 1.75} />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </>
  );
}
