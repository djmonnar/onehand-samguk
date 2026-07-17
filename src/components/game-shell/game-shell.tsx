"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

const LOGICAL_WIDTH = 360;
const LOGICAL_HEIGHT = 640;

interface GameShellProps {
  children: ReactNode;
}

export function GameShell({ children }: GameShellProps) {
  const scaleStageRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({ scale: 1, offsetX: 0, offsetY: 0 });

  useEffect(() => {
    const scaleStage = scaleStageRef.current;
    if (scaleStage === null) {
      return;
    }

    const updateLayout = () => {
      const { width, height } = scaleStage.getBoundingClientRect();
      if (width <= 0 || height <= 0) {
        return;
      }
      const scale = Math.min(width / LOGICAL_WIDTH, height / LOGICAL_HEIGHT);
      setLayout({
        scale,
        offsetX: Math.max(0, (width - LOGICAL_WIDTH * scale) / 2),
        offsetY: Math.max(0, (height - LOGICAL_HEIGHT * scale) / 2),
      });
    };

    updateLayout();
    const resizeObserver = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(updateLayout);
    resizeObserver?.observe(scaleStage);
    window.addEventListener("resize", updateLayout);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("resize", updateLayout);
    };
  }, []);

  return (
    <div className="viewport-stage">
      <section
        className="game-shell"
        aria-label="한손삼국지 게임 화면"
      >
        <div className="game-safe-area">
          <div ref={scaleStageRef} className="game-scale-stage">
            <div
              className="game-logical-layer"
              style={{
                left: layout.offsetX,
                top: layout.offsetY,
                transform: `scale(${layout.scale})`,
              }}
            >
              {children}
            </div>
          </div>
        </div>
      </section>
      <aside className="rotate-notice" role="status">
        <span aria-hidden="true">↻</span>
        <strong>세로 화면으로 돌려주세요</strong>
        <small>한 손 전투는 세로 모드에 최적화되어 있습니다.</small>
      </aside>
    </div>
  );
}
