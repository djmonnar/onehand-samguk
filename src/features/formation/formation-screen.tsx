"use client";

import { useState, type DragEvent } from "react";
import { TopResourceBar } from "@/components/top-resource-bar";
import { PixelButton } from "@/components/ui/pixel-button";
import { PixelFrame } from "@/components/ui/pixel-frame";
import { getHeroById, getStageById, STAGES } from "@/data";
import { useGameStore } from "@/stores/game-store";
import type { Lane } from "@/types";
import {
  calculateFormationPower,
  calculateHeroPower,
  equipmentSummary,
  getTroopMatchup,
  LANE_LABELS,
  TROOP_LABELS,
} from "./formation-utils";

const LANES: readonly Lane[] = ["left", "center", "right"];

const MATCHUP_COPY = {
  advantage: { symbol: "↑", label: "우세" },
  disadvantage: { symbol: "↓", label: "열세" },
  neutral: { symbol: "·", label: "대등" },
} as const;

function HeroMedallion({ heroId }: { heroId: string }) {
  const hero = getHeroById(heroId);
  const shortName = hero?.name.slice(0, 1) ?? "?";

  return (
    <span className={`hero-medallion hero-medallion-${heroId}`} aria-hidden="true">
      <i />
      <b>{shortName}</b>
    </span>
  );
}

export function FormationScreen() {
  const save = useGameStore((state) => state.save);
  const selectedFormation = useGameStore((state) => state.selectedFormation);
  const currentBattleStageId = useGameStore((state) => state.currentBattleStageId);
  const assignHeroToLane = useGameStore((state) => state.assignHeroToLane);
  const removeHeroFromLane = useGameStore((state) => state.removeHeroFromLane);
  const updateSave = useGameStore((state) => state.updateSave);
  const flushSave = useGameStore((state) => state.flushSave);
  const startExpedition = useGameStore((state) => state.startExpedition);
  const setScreen = useGameStore((state) => state.setScreen);
  const [selectedLane, setSelectedLane] = useState<Lane>("left");
  const [feedback, setFeedback] = useState("장수 카드를 탭하거나 끌어서 전선에 배치하세요.");

  const resourceFeedback = {
    gold: "금화는 장수와 무구 성장에 사용합니다.",
    jade: "옥패는 선술집 등용과 희귀 상품에 사용합니다.",
    stamina: "체력 10을 사용해 새 원정을 시작합니다.",
    mail: "우편함은 추후 업데이트 예정입니다.",
    event: "이벤트 전장은 추후 업데이트 예정입니다.",
    attendance: "출석 보상은 추후 업데이트 예정입니다.",
    more: "설정 메뉴는 추후 업데이트 예정입니다.",
  } as const;

  const stage = getStageById(currentBattleStageId) ?? STAGES[0];
  const ownedHeroIds = Object.keys(save.heroes).filter(
    (heroId) => getHeroById(heroId) !== undefined,
  );
  const formationPower = calculateFormationPower(selectedFormation, save);
  const formationReady = Object.values(selectedFormation).every(
    (heroId) => heroId !== null,
  );
  const canStart = formationReady && save.player.stamina >= 10;

  const placeHero = (lane: Lane, heroId: string) => {
    if (assignHeroToLane(lane, heroId)) {
      const heroName = getHeroById(heroId)?.name ?? "장수";
      setFeedback(`${heroName}을(를) ${LANE_LABELS[lane]}에 배치했습니다.`);
      setSelectedLane(lane);
    } else {
      setFeedback("보유한 장수만 편성할 수 있습니다.");
    }
  };

  const onDrop = (event: DragEvent<HTMLDivElement>, lane: Lane) => {
    event.preventDefault();
    const heroId = event.dataTransfer.getData("text/plain");
    placeHero(lane, heroId);
  };

  const saveFormation = () => {
    updateSave((current) => ({
      ...current,
      formation: { ...selectedFormation },
    }));
    flushSave();
    setFeedback("좌·중·우 편성을 이 기기에 저장했습니다.");
  };

  const beginBattle = () => {
    if (!formationReady) {
      setFeedback("세 전선에 장수 3명을 모두 배치해야 합니다.");
      return;
    }
    if (save.player.stamina < 10) {
      setFeedback("원정 시작에는 체력 10이 필요합니다.");
      return;
    }
    if (!startExpedition()) {
      setFeedback("원정을 시작하지 못했습니다. 편성과 체력을 확인하세요.");
    }
  };

  return (
    <main className="formation-screen" aria-labelledby="formation-title">
      <TopResourceBar
        compact
        onAction={(action) => setFeedback(resourceFeedback[action])}
      />

      <header className="formation-header">
        <button
          type="button"
          className="screen-back-button"
          onClick={() => setScreen("home")}
          aria-label="메인 화면으로 돌아가기"
        >
          ‹
        </button>
        <div>
          <span>출진 준비</span>
          <h1 id="formation-title">삼군 편성</h1>
        </div>
        <span className="formation-count" aria-label="배치된 장수 수">
          {Object.values(selectedFormation).filter(Boolean).length}/3
        </span>
      </header>

      <section className="formation-board" aria-label="좌군 중군 우군 편성 슬롯">
        {LANES.map((lane) => {
          const heroId = selectedFormation[lane];
          const hero = heroId === null ? undefined : getHeroById(heroId);
          const enemy = stage.enemySquads.find((squad) => squad.lane === lane);
          const matchup = hero !== undefined && enemy !== undefined
            ? getTroopMatchup(hero.troopType, enemy.troopType)
            : "neutral";
          const matchupCopy = MATCHUP_COPY[matchup];

          return (
            <div
              key={lane}
              className={`formation-slot${selectedLane === lane ? " formation-slot-selected" : ""}`}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => onDrop(event, lane)}
            >
              <button
                type="button"
                className="formation-slot-select"
                onClick={() => setSelectedLane(lane)}
                aria-pressed={selectedLane === lane}
                aria-label={`${LANE_LABELS[lane]} 슬롯 선택${hero === undefined ? ", 비어 있음" : `, ${hero.name} 배치됨`}`}
              >
                <span className="lane-name">{LANE_LABELS[lane]}</span>
                {hero === undefined ? (
                  <span className="empty-slot-mark" aria-hidden="true">＋</span>
                ) : (
                  <>
                    <HeroMedallion heroId={hero.id} />
                    <strong>{hero.name}</strong>
                    <small>Lv.{save.heroes[hero.id]?.level} · {TROOP_LABELS[hero.troopType]}</small>
                    <span className={`matchup-badge matchup-${matchup}`}>
                      {matchupCopy.symbol} {matchupCopy.label}
                    </span>
                  </>
                )}
              </button>
              {hero !== undefined && (
                <button
                  type="button"
                  className="remove-hero-button"
                  onClick={() => {
                    removeHeroFromLane(lane);
                    setFeedback(`${LANE_LABELS[lane]} 배치를 해제했습니다.`);
                  }}
                  aria-label={`${LANE_LABELS[lane]}의 ${hero.name} 배치 해제`}
                >
                  ×
                </button>
              )}
            </div>
          );
        })}
      </section>

      <div className="formation-power-strip">
        <div>
          <span>아군 전투력</span>
          <strong>{formationPower.toLocaleString("ko-KR")}</strong>
        </div>
        <i aria-hidden="true">VS</i>
        <div>
          <span>추천 전투력</span>
          <strong>{stage.recommendedPower.toLocaleString("ko-KR")}</strong>
        </div>
      </div>

      <section className="owned-heroes" aria-labelledby="owned-heroes-title">
        <header>
          <h2 id="owned-heroes-title">보유 장수</h2>
          <span>선택 전선: {LANE_LABELS[selectedLane]}</span>
        </header>
        <div className="hero-roster">
          {ownedHeroIds.map((heroId) => {
            const hero = getHeroById(heroId);
            if (hero === undefined) {
              return null;
            }
            const assignedLane = LANES.find(
              (lane) => selectedFormation[lane] === heroId,
            );

            return (
              <button
                type="button"
                key={heroId}
                className="hero-roster-card"
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData("text/plain", heroId);
                  event.dataTransfer.effectAllowed = "move";
                }}
                onClick={() => placeHero(selectedLane, heroId)}
                aria-label={`${hero.name}, ${TROOP_LABELS[hero.troopType]}, ${LANE_LABELS[selectedLane]}에 배치`}
              >
                <HeroMedallion heroId={heroId} />
                <span>
                  <strong>{hero.name}</strong>
                  <small>{TROOP_LABELS[hero.troopType]} · 전투력 {calculateHeroPower(heroId, save).toLocaleString("ko-KR")}</small>
                  <small>{equipmentSummary(heroId, save)}</small>
                </span>
                {assignedLane !== undefined && <i>{LANE_LABELS[assignedLane]}</i>}
              </button>
            );
          })}
        </div>
      </section>

      <PixelFrame className="scout-panel">
        <header>
          <div>
            <span>적 정찰</span>
            <strong>{stage.index}전 · {stage.name}</strong>
          </div>
          <small>{stage.type === "boss" ? "BOSS" : stage.type === "elite" ? "정예" : "일반"}</small>
        </header>
        <div className="enemy-lanes">
          {stage.enemySquads.map((enemy) => (
            <div key={enemy.id}>
              <span>{LANE_LABELS[enemy.lane]}</span>
              <b>{TROOP_LABELS[enemy.troopType]}</b>
              <small>Lv.{enemy.level} {enemy.isBoss ? "장각" : enemy.isElite ? "정예" : "황건군"}</small>
            </div>
          ))}
        </div>
        <p>
          <b>상성</b> 창병 › 기병 › 궁병 › 보병 › 창병
          {stage.bossHint !== undefined && <span>{stage.bossHint}</span>}
        </p>
      </PixelFrame>

      <p className="formation-feedback" role="status" aria-live="polite">
        {feedback}
      </p>

      <footer className="formation-actions">
        <PixelButton variant="secondary" onClick={saveFormation}>
          편성 저장
        </PixelButton>
        <PixelButton
          variant="primary"
          onClick={beginBattle}
          disabled={!canStart}
          aria-describedby="formation-start-help"
        >
          전투 시작 · 체력 10
        </PixelButton>
        <span id="formation-start-help" className="sr-only">
          장수 3명을 편성하고 체력 10을 보유해야 시작할 수 있습니다.
        </span>
      </footer>
    </main>
  );
}
