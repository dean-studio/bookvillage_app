import { BottomNav } from "@/components/bottom-nav";
import { AutoLogout } from "@/components/auto-logout";
import { QueryProvider } from "@/components/query-provider";
import { NoticePopup } from "@/components/notice-popup";
import { InstallPrompt } from "@/components/install-prompt";

export default function ResidentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <QueryProvider>
      <div className="flex h-dvh flex-col">
        <AutoLogout />
        {/* resident-body: 하단 메뉴의 가운데 둥근 버튼만큼 본문 끝에 여백 (globals.css) */}
        <div className="resident-body flex flex-1 flex-col overflow-hidden">{children}</div>
        <BottomNav />
        <NoticePopup />
        <InstallPrompt />
      </div>
    </QueryProvider>
  );
}
