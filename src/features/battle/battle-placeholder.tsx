"use client";

import { TopResourceBar } from "@/components/top-resource-bar";
import { PixelButton } from "@/components/ui/pixel-button";
import { PixelFrame } from "@/components/ui/pixel-frame";
import { getStageById } from "@/data";
import { useGameStore } from "@/stores/game-store";
import { LANE_LABELS } from "@/features/formation/formation-utils";

export function BattlePlaceholder() {
  const stageId = useGameStore((state) => state.currentBattleStageId);
  const setScreen = useGameStore((state) => state.setScreen);
  const stage = getStageById(stageId);

  return (
    <main className="battle-placeholder" aria-labelledby="battle-placeholder-title">
      <TopResourceBar compact />
      <header>
        <button
          type="button"
          className="screen-back-button"
          onClick={() => setScreen("formation")}
          aria-label="편성 화면으로 돌아가기"
        >
          ‹
        </button>
        <div>
          <span>1장 황건적의 난</span>
          <h1 id="battle-placeholder-title">{stage?.name ?? "황건 척후대"}</h1>
        </div>
      </header>

      <section className="placeholder-battlefield" aria-label="세 전선 전투 준비 화면">
        {(["left", "center", "right"] as const).map((lane) => (
          <div className="placeholder-lane" key={lane}>
            <span>{LANE_LABELS[lane]}</span>
            <i className="enemy-squad-dot" aria-hidden="true">黃</i>
            <b aria-hidden="true">⋮</b>
            <i className="ally-squad-dot" aria-hidden="true">蜀</i>
          </div>
        ))}
      </section>

      <PixelFrame className="battle-bridge-notice">
        <span aria-hidden="true">⚔</span>
        <h2>전투 진입 완료</h2>
        <p>
          편성과 체력 소모가 저장되었습니다. 이 화면은 실제 Phaser 전투 화면으로
          교체되는 연결 지점입니다.
        </p>
        <PixelButton variant="secondary" onClick={() => setScreen("formation")}>
          편성으로 돌아가기
        </PixelButton>
      </PixelFrame>
    </main>
  );
}
