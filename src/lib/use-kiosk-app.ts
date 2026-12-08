"use client";

import { useSyncExternalStore } from "react";
import { isKioskApp } from "@/lib/kiosk-app";

const noop = () => () => {};

/** 키오스크 앱 안인지. 서버 렌더와 첫 그림은 false, 브라우저에서 바로 true 로 바뀐다 */
export function useIsKioskApp(): boolean {
  return useSyncExternalStore(noop, isKioskApp, () => false);
}
