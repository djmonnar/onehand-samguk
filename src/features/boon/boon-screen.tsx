"use client";

import { PixelButton } from "@/components/ui/pixel-button";
import { PixelFrame } from "@/components/ui/pixel-frame";
import { getBoonById, getHeroById, getStageByIndex } from "@/data";
import { useGameStore } from "@/stores/game-store";

const RARITY_LABELS = {
  common: "일반",
  rare: "희귀",
  epic: "영웅",
} as const;

export function BoonScreen() {
  const run = useGameStore((state) => state.save.currentRun);
  const selectBoon = useGameStore((state) => state.selectBoon);
  const continueExpedition = useGameStore((state) => state.continueExpedition);
  const setScreen = useGameStore((state) => state.setScreen);

  if (run?.status !== "active") {
    return (
      <main className="boon-screen empty-feature-screen">
        <PixelFrame>
          <h1>선택할 강화가 없습니다</h1>
          <PixelButton variant="primary" onClick={() => setScreen("home")}>
            메인으로
          </PixelButton>
        </PixelFrame>
      </main>
    );
  }

  const awaitingChoice = run.phase === "boon";
  const selectedId = awaitingChoice
    ? undefined
    : run.selectedBoonIds.at(-1);
  const nextStage = getStageByIndex(run.currentStageIndex);

  return (
    <main className="boon-screen" aria-labelledby="boon-title">
      <header className="feature-header">
        <button type="button" onClick={() => setScreen("home")} aria-label="메인으로">‹</button>
        <div>
          <span>{awaitingChoice ? `${run.currentStageIndex}전 승리 보상` : "강화 선택 완료"}</span>
          <h1 id="boon-title">임시 강화</h1>
        </div>
        <b>{run.selectedBoonIds.length}/9</b>
      </header>

      <section className="boon-banner">
        <span aria-hidden="true">策</span>
        <div>
          <strong>{awaitingChoice ? "이번 원정의 계책을 고르십시오" : "새 계책이 군세에 깃들었습니다"}</strong>
          <small>선택한 효과는 이번 원정의 다음 전투부터 실제 계산에 적용됩니다.</small>
        </div>
      </section>

      {awaitingChoice ? (
        <section className="boon-choice-grid" aria-label="임시 강화 선택지">
          {run.pendingBoonIds.map((boonId) => {
            const boon = getBoonById(boonId);
            if (boon === undefined) return null;
            const synergy = boon.relevantTroopTypes?.some((troop) =>
              run.selectedHeroIds.some(
                (heroId) => getHeroById(heroId)?.troopType === troop,
              ),
            );
            return (
              <button
                type="button"
                key={boon.id}
                className={`boon-card boon-${boon.rarity}`}
                onClick={() => selectBoon(boon.id)}
              >
                <span className="boon-icon" aria-hidden="true">{boon.category === "troop" ? "兵" : boon.category === "skill" ? "技" : boon.category === "survival" ? "守" : "策"}</span>
                <small>{RARITY_LABELS[boon.rarity]} · {synergy ? "편성 시너지" : "원정 강화"}</small>
                <strong>{boon.name}</strong>
                <p>{boon.description}</p>
                <i>선택</i>
              </button>
            );
          })}
        </section>
      ) : (
        <PixelFrame className="boon-selected-card">
          <span aria-hidden="true">得</span>
          <strong>{getBoonById(selectedId ?? "")?.name ?? "강화 선택 완료"}</strong>
          <p>{getBoonById(selectedId ?? "")?.description}</p>
          <small>다음 전투: {nextStage?.index}전 · {nextStage?.name}</small>
        </PixelFrame>
      )}

      <section className="owned-boons" aria-label="현재 보유 강화">
        <h2>현재 보유 강화</h2>
        {run.selectedBoonIds.length === 0 ? (
          <p>아직 선택한 강화가 없습니다.</p>
        ) : (
          <ul>
            {run.selectedBoonIds.map((boonId) => (
              <li key={boonId}>{getBoonById(boonId)?.name ?? boonId}</li>
            ))}
          </ul>
        )}
      </section>

      {!awaitingChoice && (
        <footer className="feature-actions">
          <PixelButton variant="secondary" onClick={() => setScreen("home")}>메인으로</PixelButton>
          <PixelButton variant="primary" onClick={continueExpedition}>다음 전투</PixelButton>
        </footer>
      )}
    </main>
  );
}
