"use client";

import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import { Maximize2, X, ZoomIn, ZoomOut } from "lucide-react";

// 서가 지도(작게 보기 + 눌러서 크게 보기). 도서 상세와 셀프 대여의 도서 정보가 같이 쓴다.
// 열림·배율·위치 상태는 부르는 화면이 그대로 갖고, 여기서는 그리기만 한다.

export type Shelf = {
  id: string;
  name: string;
  position_x: number;
  position_y: number;
  width: number;
  height: number;
  color: string;
  type: "shelf" | "label";
  font_size: number;
  font_bold: boolean;
};

export type MapDrag = { startX: number; startY: number; startPosX: number; startPosY: number };

function getShelfDisplayName(name: string, type: string): string {
  if (type === "label" && name.startsWith("icon:")) {
    const parts = name.split(":");
    return parts.slice(2).join(":") || "";
  }
  return name;
}

const CELL = 60;
const PAD = 10;

export function ShelfMap({
  shelves,
  locationGroup,
  mapOpen,
  setMapOpen,
  mapScale,
  setMapScale,
  mapPos,
  setMapPos,
  mapDragRef,
  overlayZ,
}: {
  shelves: Shelf[];
  /** 이 책의 책장 이름 (지도에서 강조) */
  locationGroup: string;
  mapOpen: boolean;
  setMapOpen: (open: boolean) => void;
  mapScale: number;
  setMapScale: Dispatch<SetStateAction<number>>;
  mapPos: { x: number; y: number };
  setMapPos: (pos: { x: number; y: number }) => void;
  mapDragRef: MutableRefObject<MapDrag | null>;
  /** 크게 보기 화면의 z-index 클래스 */
  overlayZ: string;
}) {
  if (shelves.length === 0) return null;

  let minX = Infinity, minY = Infinity, maxX = 0, maxY = 0;
  for (const s of shelves) {
    minX = Math.min(minX, s.position_x);
    minY = Math.min(minY, s.position_y);
    maxX = Math.max(maxX, s.position_x + s.width);
    maxY = Math.max(maxY, s.position_y + s.height);
  }
  const vbW = (maxX - minX) * CELL + PAD * 2;
  const vbH = (maxY - minY) * CELL + PAD * 2;

  // 하이라이트 서재를 중심으로 미니맵을 확대해서 보여줄 viewBox 계산
  const target = shelves.find((s) => s.type === "shelf" && s.name === locationGroup);
  let miniViewBox = `0 0 ${vbW} ${vbH}`;
  if (target) {
    const tx = (target.position_x - minX) * CELL + PAD;
    const ty = (target.position_y - minY) * CELL + PAD;
    const tw = target.width * CELL;
    const th = target.height * CELL;
    // 서재 주변으로 여유(서재 크기의 1.2배)를 두고 확대
    const marginX = tw * 1.2;
    const marginY = th * 1.2;
    // 전체 맵 범위를 벗어나지 않게 보정, 최소 크기 보장
    const bw = Math.min(tw + marginX * 2, vbW);
    const bh = Math.min(th + marginY * 2, vbH);
    const bx = Math.max(0, Math.min(tx - marginX, vbW - bw));
    const by = Math.max(0, Math.min(ty - marginY, vbH - bh));
    miniViewBox = `${bx} ${by} ${bw} ${bh}`;
  }

  const renderShelfSvg = (fullView: boolean) => (
    <>
      <style>{`
        @keyframes pulse-shelf {
          0%, 100% { stroke-width: 4; }
          50% { stroke-width: 8; }
        }
        @keyframes pulse-glow {
          0%, 100% { opacity: 0.25; transform: scale(1); }
          50% { opacity: 0.6; transform: scale(1.04); }
        }
      `}</style>
      {shelves.map((s) => {
        const isHighlighted = s.type === "shelf" && s.name === locationGroup;
        const x = (s.position_x - minX) * CELL + PAD;
        const y = (s.position_y - minY) * CELL + PAD;
        const w = s.width * CELL - 4;
        const h = s.height * CELL - 4;
        const displayName = getShelfDisplayName(s.name, s.type);
        const fontSize = s.font_size > 0 ? Math.min(s.font_size, h * 0.5) : Math.min(10, h * 0.4);
        // 전체보기에서는 비하이라이트 서재도 또렷하게, 미니맵에서는 흐리게
        const dimOpacity = fullView ? 0.9 : 0.25;
        const dimFill = fullView ? s.color + "22" : s.color + "12";
        const dimStroke = fullView ? 1.5 : 1;
        const dimTextOpacity = fullView ? 0.85 : 0.4;

        return (
          <g key={s.id}>
            {/* 하이라이트: 뒤에 깔리는 글로우(펄스) */}
            {isHighlighted && (
              <rect
                x={x + 2}
                y={y + 2}
                width={w}
                height={h}
                rx={4}
                fill={s.color}
                style={{ transformOrigin: `${x + 2 + w / 2}px ${y + 2 + h / 2}px`, animation: "pulse-glow 1.1s ease-in-out infinite" }}
              />
            )}
            <rect
              x={x + 2}
              y={y + 2}
              width={w}
              height={h}
              rx={4}
              fill={isHighlighted ? s.color : dimFill}
              fillOpacity={isHighlighted ? 0.85 : 1}
              stroke={s.color}
              strokeWidth={isHighlighted ? 4 : dimStroke}
              strokeDasharray={s.type === "label" ? "4 2" : undefined}
              opacity={isHighlighted ? 1 : dimOpacity}
              style={isHighlighted ? { animation: "pulse-shelf 1.1s ease-in-out infinite" } : undefined}
            />
            <text
              x={x + 2 + w / 2}
              y={y + 2 + h / 2}
              textAnchor="middle"
              dominantBaseline="central"
              fill={isHighlighted ? "#fff" : s.color}
              fontSize={isHighlighted ? fontSize * 1.15 : fontSize}
              fontWeight={s.font_bold || isHighlighted ? "bold" : "normal"}
              opacity={isHighlighted ? 1 : dimTextOpacity}
            >
              {displayName}
            </text>
          </g>
        );
      })}
    </>
  );

  return (
    <>
      <div
        className="group relative mt-3 cursor-pointer"
        onClick={() => { setMapOpen(true); setMapScale(1); setMapPos({ x: 0, y: 0 }); }}
      >
        <div className="relative overflow-hidden rounded-lg border border-line bg-card">
          <svg viewBox={miniViewBox} className="block max-h-[240px] w-full">
            {renderShelfSvg(false)}
          </svg>
          <span className="absolute bottom-2 right-2 flex size-9 items-center justify-center rounded-full border border-line bg-card transition-colors group-hover:bg-accent">
            <Maximize2 className="size-4" />
          </span>
        </div>
        <p className="mt-1.5 text-center text-[clamp(0.85rem,1.7vw,1rem)] text-muted-foreground">
          터치하면 크게 볼 수 있어요
        </p>
      </div>

      {mapOpen && (
        <div
          className={`fixed inset-0 ${overlayZ} flex flex-col bg-background`}
          onClick={(e) => { if (e.target === e.currentTarget) setMapOpen(false); }}
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line py-[1vh] pl-4 pr-2">
            <span className="min-w-0 truncate text-[clamp(1.1rem,2.5vw,1.4rem)] font-extrabold tracking-[-0.03em]">
              서가 위치 - {locationGroup}
            </span>
            <button
              onClick={() => setMapOpen(false)}
              className="flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-secondary active:bg-accent"
            >
              <X className="size-6" />
            </button>
          </div>

          <div
            className="flex-1 touch-none overflow-hidden bg-card"
            onWheel={(e) => {
              e.preventDefault();
              setMapScale((prev) => Math.min(5, Math.max(0.5, prev + (e.deltaY > 0 ? -0.2 : 0.2))));
            }}
            onPointerDown={(e) => {
              (e.target as HTMLElement).setPointerCapture(e.pointerId);
              mapDragRef.current = { startX: e.clientX, startY: e.clientY, startPosX: mapPos.x, startPosY: mapPos.y };
            }}
            onPointerMove={(e) => {
              if (!mapDragRef.current) return;
              setMapPos({
                x: mapDragRef.current.startPosX + (e.clientX - mapDragRef.current.startX),
                y: mapDragRef.current.startPosY + (e.clientY - mapDragRef.current.startY),
              });
            }}
            onPointerUp={() => { mapDragRef.current = null; }}
            onTouchStart={(e) => {
              if (e.touches.length === 2) {
                const dist = Math.hypot(
                  e.touches[0].clientX - e.touches[1].clientX,
                  e.touches[0].clientY - e.touches[1].clientY
                );
                (e.currentTarget as HTMLElement & { _pinchStart?: number; _pinchScale?: number })._pinchStart = dist;
                (e.currentTarget as HTMLElement & { _pinchScale?: number })._pinchScale = mapScale;
              }
            }}
            onTouchMove={(e) => {
              if (e.touches.length === 2) {
                const el = e.currentTarget as HTMLElement & { _pinchStart?: number; _pinchScale?: number };
                const dist = Math.hypot(
                  e.touches[0].clientX - e.touches[1].clientX,
                  e.touches[0].clientY - e.touches[1].clientY
                );
                if (el._pinchStart && el._pinchScale) {
                  const newScale = el._pinchScale * (dist / el._pinchStart);
                  setMapScale(Math.min(5, Math.max(0.5, newScale)));
                }
              }
            }}
          >
            <svg
              viewBox={`0 0 ${vbW} ${vbH}`}
              className="h-full w-full"
              style={{
                transform: `translate(${mapPos.x}px, ${mapPos.y}px) scale(${mapScale})`,
                transformOrigin: "center center",
              }}
            >
              {renderShelfSvg(true)}
            </svg>
          </div>

          <div className="flex shrink-0 items-center justify-center gap-3 border-t border-line bg-background px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <button
              onClick={() => setMapScale((s) => Math.max(0.5, s - 0.3))}
              className="flex size-11 items-center justify-center rounded-full border border-line bg-card hover:bg-accent"
            >
              <ZoomOut className="size-5" />
            </button>
            <span className="min-w-[3.5rem] text-center text-base font-semibold tabular-nums">
              {Math.round(mapScale * 100)}%
            </span>
            <button
              onClick={() => setMapScale((s) => Math.min(5, s + 0.3))}
              className="flex size-11 items-center justify-center rounded-full border border-line bg-card hover:bg-accent"
            >
              <ZoomIn className="size-5" />
            </button>
            <button
              onClick={() => { setMapScale(1); setMapPos({ x: 0, y: 0 }); }}
              className="h-11 rounded-full border border-line bg-card px-4 text-base font-semibold hover:bg-accent"
            >
              초기화
            </button>
          </div>
        </div>
      )}
    </>
  );
}
