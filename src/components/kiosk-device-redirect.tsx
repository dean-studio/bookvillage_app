"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { isKioskDevice } from "@/lib/kiosk";

// kiosk_mode = "device" 지점: 키오스크로 지정한 기기(입구 태블릿 등)는 첫 화면 대신 대여하기(리더기 대기) 화면으로 보낸다.
// 첫 화면은 정적 페이지라 서버에서 기기를 알 수 없어 브라우저에서 판단한다.
export function KioskDeviceRedirect() {
  const router = useRouter();
  useEffect(() => {
    if (isKioskDevice()) router.replace("/rent");
  }, [router]);
  return null;
}
