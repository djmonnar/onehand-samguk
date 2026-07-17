"use client";

import { PixelButton } from "@/components/ui/pixel-button";
import { PixelFrame } from "@/components/ui/pixel-frame";
import { getEquipmentById, getHeroById, getStageById } from "@/data";
import { useGameStore } from "@/stores/game-store";
import type { CurrencyId, Reward } from "@/types";

const CURRENCY_LABELS: Readonly<Record<CurrencyId, string>> = {
  gold: "금화",
  jade: "옥패",
  stamina: "체력",
  recruitmentTickets: "등용권",
  souls: "전혼",
  refineStones: "정련석",
  playerExp: "주공 경험치",
};

const ITEM_LABELS: Readonly<Record<string, string>> = {
  "hero-exp-book": "영웅 경험서",
  "random-equipment-chest": "무작위 무구 상자",
  "hero-shard-selector": "장수 조각 선택 상자",
};

const NUMBER_FORMATTER = new Intl.NumberFormat("ko-KR");

function formatElapsedTime(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1_000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return minutes > 0
    ? `${minutes}분 ${seconds.toString().padStart(2, "0")}초`
    : `${seconds}초`;
}

function rewardLabel(reward: Reward): string {
  if (reward.kind === "currency") {
    return CURRENCY_LABELS[reward.currency];
  }
  if (reward.kind === "item") {
    return ITEM_LABELS[reward.itemId] ?? `아이템 (${reward.itemId})`;
  }
  if (reward.kind === "hero") {
    return getHeroById(reward.heroId)?.name ?? `장수 (${reward.heroId})`;
  }
  return getEquipmentById(reward.equipmentId)?.name ?? `무구 (${reward.equipmentId})`;
}

function RewardPreview({ rewards }: { rewards: readonly Reward[] }) {
  return (
    <section className="result-rewards" aria-labelledby="result-rewards-title">
      <h2 id="result-rewards-title">획득 보상</h2>
      {rewards.length === 0 ? (
        <p className="result-empty-rewards">획득한 보상이 없습니다.</p>
      ) : (
        <ul aria-label="획득 보상">
          {rewards.map((reward, index) => (
            <li key={`${reward.kind}-${index}`}>
              <span>{rewardLabel(reward)}</span>
              <strong>×{NUMBER_FORMATTER.format(reward.amount)}</strong>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ResultScreen() {
  const result = useGameStore((state) => state.save.lastBattleResult);
  const run = useGameStore((state) => state.save.currentRun);
  const pendingHeroReveal = useGameStore((state) => state.save.pendingHeroReveal);
  const acknowledgeHeroReveal = useGameStore((state) => state.acknowledgeHeroReveal);
  const setScreen = useGameStore((state) => state.setScreen);

  if (result === undefined) {
    return (
      <main className="result-placeholder result-screen" aria-labelledby="result-title">
        <PixelFrame className="result-card">
          <span className="result-defeat" aria-hidden="true">
            ?
          </span>
          <p>완료된 전투 정보가 없습니다</p>
          <h1 id="result-title">전투 기록을 찾을 수 없습니다</h1>
          <div className="result-actions">
            <PixelButton variant="primary" fullWidth onClick={() => setScreen("home")}>
              메인으로
            </PixelButton>
          </div>
        </PixelFrame>
      </main>
    );
  }

  const victory = result.outcome === "victory";
  const stage = getStageById(result.stageId);

  return (
    <main
      className={`result-placeholder result-screen result-screen-${result.outcome}`}
      aria-labelledby="result-title"
    >
      <PixelFrame className="result-card">
        <span className={victory ? "result-victory" : "result-defeat"} aria-hidden="true">
          {victory ? "勝" : "敗"}
        </span>
        <p>{victory ? "아군이 전장을 장악했습니다" : "부대를 재정비할 시간입니다"}</p>
        <h1 id="result-title">{victory ? "전투 승리" : "전투 패배"}</h1>

        <dl className="result-summary" aria-label="전투 요약">
          <div>
            <dt>도달 전장</dt>
            <dd>{stage === undefined ? result.stageId : `${stage.index}전 · ${stage.name}`}</dd>
          </div>
          <div>
            <dt>전투 시간</dt>
            <dd>{formatElapsedTime(result.elapsedMs)}</dd>
          </div>
          <div>
            <dt>격파 부대</dt>
            <dd>{NUMBER_FORMATTER.format(result.defeatedEnemyIds.length)}개</dd>
          </div>
        </dl>

        <RewardPreview rewards={result.rewards} />

        {victory ? (
          <p className="result-next-step-note">
            {pendingHeroReveal !== undefined
              ? "장각을 최초로 격파했습니다. 확정 등용된 장수를 확인하세요."
              : run?.phase === "boon"
                ? "보상은 즉시 저장되었습니다. 세 가지 강화 중 하나를 선택해야 다음 전투로 진행할 수 있습니다."
                : "챕터 원정이 완료되었습니다. 획득한 보상은 모두 저장되었습니다."}
          </p>
        ) : (
          <p className="result-next-step-note">
            이번 원정의 임시 강화는 모두 사라졌습니다. 이전 전투에서 획득한 영구 보상은 유지되며, 새 원정은 1전부터 시작합니다.
          </p>
        )}

        <div className="result-actions">
          <PixelButton variant="secondary" onClick={() => setScreen("home")}>
            메인으로
          </PixelButton>
          {victory ? (
            <PixelButton
              variant="primary"
              onClick={() => {
                if (pendingHeroReveal !== undefined) {
                  setScreen("heroReveal");
                } else if (run?.phase === "boon") {
                  setScreen("boon");
                } else {
                  acknowledgeHeroReveal();
                }
              }}
            >
              {pendingHeroReveal !== undefined
                ? "장수 공개"
                : run?.phase === "boon"
                  ? "강화 선택"
                  : "원정 마치기"}
            </PixelButton>
          ) : (
            <PixelButton
              variant="primary"
              onClick={() => setScreen("formation")}
            >
              새 원정 준비
            </PixelButton>
          )}
        </div>
      </PixelFrame>
    </main>
  );
}
