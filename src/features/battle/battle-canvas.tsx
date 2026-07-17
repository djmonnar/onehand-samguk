"use client";

import { useEffect, useRef, useState } from "react";
import type { Formation, GameSave } from "@/types";
import type {
  BattleUiCommand,
  BattleViewSnapshot,
  PhaserBattleController,
} from "@/game/battle/adapters/battle-view";

export interface BattleCompletion {
  outcome: "victory" | "defeat";
  stageId: string;
  elapsedMs: number;
  defeatedEnemyIds: string[];
}

interface BattleCanvasProps {
  instanceKey: number;
  save: GameSave;
  formation: Formation;
  stageId: string;
  debug: boolean;
  onSnapshot: (snapshot: BattleViewSnapshot) => void;
  onController: (controller: PhaserBattleController | null) => void;
  onComplete: (result: BattleCompletion) => void;
}

export function BattleCanvas({
  instanceKey,
  save,
  formation,
  stageId,
  debug,
  onSnapshot,
  onController,
  onComplete,
}: BattleCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }

    let disposed = false;
    let didComplete = false;
    let controller: PhaserBattleController | null = null;
    setLoadError(null);

    const pauseWhenHidden = () => {
      if (document.visibilityState === "hidden") {
        controller?.dispatch({ type: "set-paused", paused: true });
      }
    };
    document.addEventListener("visibilitychange", pauseWhenHidden);

    void import("@/game/battle/adapters/phaser-battle-adapter")
      .then(({ createPhaserBattleAdapter }) => {
        if (disposed) {
          return;
        }
        const createdController = createPhaserBattleAdapter({
          parent: host,
          save,
          formation,
          stageId,
          debug,
          onSnapshot: (snapshot: BattleViewSnapshot) => {
            if (!disposed) {
              onSnapshot(snapshot);
            }
          },
          onComplete: (result: BattleCompletion) => {
            if (disposed || didComplete) {
              return;
            }
            didComplete = true;
            onComplete(result);
          },
        });
        controller = createdController;
        onController(createdController);
        onSnapshot(createdController.getSnapshot());
      })
      .catch((error: unknown) => {
        if (!disposed) {
          setLoadError(error instanceof Error ? error.message : "전투 화면을 불러오지 못했습니다.");
        }
      });

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", pauseWhenHidden);
      onController(null);
      controller?.destroy();
      host.replaceChildren();
    };
  }, [
    debug,
    formation,
    instanceKey,
    onComplete,
    onController,
    onSnapshot,
    save,
    stageId,
  ]);

  return (
    <div className="battle-canvas-wrap">
      <div
        ref={hostRef}
        className="battle-canvas-host"
        role="img"
        aria-label="Phaser로 렌더링된 좌군, 중군, 우군 실제 전투"
      />
      {loadError !== null && (
        <div className="battle-load-error" role="alert">
          <strong>전투 엔진 연결 실패</strong>
          <span>{loadError}</span>
        </div>
      )}
    </div>
  );
}

export function dispatchBattleCommand(
  controller: PhaserBattleController | null,
  command: BattleUiCommand,
): void {
  controller?.dispatch(command);
}
