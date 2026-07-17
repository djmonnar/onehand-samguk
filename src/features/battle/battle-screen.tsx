"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { PixelButton } from "@/components/ui/pixel-button";
import { PixelFrame } from "@/components/ui/pixel-frame";
import { getHeroById, getSkillById, getStageById } from "@/data";
import type {
  BattleOrderId,
  BattleUiCommand,
  BattleViewSnapshot,
  PhaserBattleController,
} from "@/game/battle/adapters/battle-view";
import { useGameStore } from "@/stores/game-store";
import type { Formation, Lane } from "@/types";
import { LANE_LABELS } from "@/features/formation/formation-utils";
import { BattleCanvas, type BattleCompletion } from "./battle-canvas";
import { useDebugQuery } from "@/hooks/use-debug-query";

const LANES: readonly Lane[] = ["left", "center", "right"];

const ORDER_COPY: Readonly<Record<BattleOrderId, { name: string; description: string }>> = {
  "all-charge": {
    name: "전체 돌격",
    description: "모든 아군의 공격력과 이동속도를 5초간 높입니다.",
  },
  hold: {
    name: "사수",
    description: "선택 전선이 4초간 받는 피해를 크게 줄입니다.",
  },
  "emergency-support": {
    name: "긴급 지원",
    description: "장수를 인접 전선으로 즉시 이동시킵니다.",
  },
};

function formatClock(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function adjacentLanes(lane: Lane): Lane[] {
  const index = LANES.indexOf(lane);
  return [LANES[index - 1], LANES[index + 1]].filter(
    (candidate): candidate is Lane => candidate !== undefined,
  );
}

export function BattleScreen() {
  const save = useGameStore((state) => state.save);
  const formation = useGameStore((state) => state.selectedFormation);
  const stageId = useGameStore((state) => state.currentBattleStageId);
  const setBattleStage = useGameStore((state) => state.setBattleStage);
  const abandonExpedition = useGameStore((state) => state.abandonExpedition);
  const updateSave = useGameStore((state) => state.updateSave);
  const recordBattleResult = useGameStore((state) => state.recordBattleResult);
  const [snapshot, setSnapshot] = useState<BattleViewSnapshot | null>(null);
  const [controller, setController] = useState<PhaserBattleController | null>(null);
  const [instanceKey, setInstanceKey] = useState(0);
  const [pauseMenuOpen, setPauseMenuOpen] = useState(false);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const [orderMode, setOrderMode] = useState<BattleOrderId | null>(null);
  const [skillTargetHeroId, setSkillTargetHeroId] = useState<string | null>(null);
  const debug = useDebugQuery();
  const didRecordResult = useRef(false);
  const stage = getStageById(stageId);

  const battleFormation = useMemo<Formation>(() => {
    const heroIds = save.currentRun?.selectedHeroIds;
    if (heroIds?.length === 3) {
      return { left: heroIds[0], center: heroIds[1], right: heroIds[2] };
    }
    return formation;
  }, [formation, save.currentRun?.selectedHeroIds]);

  const heroIds = useMemo(
    () => LANES.flatMap((lane) => battleFormation[lane] === null ? [] : [battleFormation[lane] as string]),
    [battleFormation],
  );

  const dispatch = useCallback((command: BattleUiCommand) => {
    controller?.dispatch(command);
  }, [controller]);

  const handleSnapshot = useCallback((nextSnapshot: BattleViewSnapshot) => {
    setSnapshot(nextSnapshot);
    if (nextSnapshot.paused) {
      setPauseMenuOpen(true);
    }
  }, []);

  const handleController = useCallback((nextController: PhaserBattleController | null) => {
    setController(nextController);
  }, []);

  const handleComplete = useCallback((result: BattleCompletion) => {
    if (didRecordResult.current) {
      return;
    }
    didRecordResult.current = true;
    recordBattleResult({
      ...result,
      rewards: [],
    });
  }, [recordBattleResult]);

  const restartBattle = () => {
    didRecordResult.current = false;
    setSnapshot(null);
    setPauseMenuOpen(false);
    setConfirmAbandon(false);
    setOrderMode(null);
    setSkillTargetHeroId(null);
    setInstanceKey((value) => value + 1);
  };

  const openPauseMenu = () => {
    dispatch({ type: "set-paused", paused: true });
    setPauseMenuOpen(true);
  };

  const resumeBattle = () => {
    dispatch({ type: "set-paused", paused: false });
    setPauseMenuOpen(false);
    setConfirmAbandon(false);
  };

  const abandonBattle = () => {
    dispatch({ type: "abandon" });
    abandonExpedition();
  };

  const dispatchOrder = (command: BattleUiCommand) => {
    dispatch(command);
    setOrderMode(null);
  };

  const isRunning = snapshot?.status === "running" && !snapshot.paused;
  const commandPoints = snapshot?.commandPoints ?? 2;
  const boss = snapshot?.squads.find((squad) => squad.isBoss && squad.alive);

  return (
    <main className="battle-screen" aria-labelledby="battle-screen-title">
      <BattleCanvas
        key={`${stageId}-${instanceKey}`}
        instanceKey={instanceKey}
        save={save}
        formation={battleFormation}
        stageId={stageId}
        debug={debug}
        onSnapshot={handleSnapshot}
        onController={handleController}
        onComplete={handleComplete}
      />

      <header className="battle-top-hud">
        <button
          type="button"
          className="battle-pause-button"
          onClick={openPauseMenu}
          aria-label="전투 일시정지 메뉴"
        >
          Ⅱ
        </button>
        <div>
          <span>1장 · {stage?.index ?? 1}전</span>
          <h1 id="battle-screen-title">{stage?.name ?? "황건 척후대"}</h1>
        </div>
        <time aria-label={`남은 시간 ${formatClock(snapshot?.remainingMs ?? (stage?.timeLimitSec ?? 60) * 1000)}`}>
          {formatClock(snapshot?.remainingMs ?? (stage?.timeLimitSec ?? 60) * 1000)}
        </time>
        {boss !== undefined && (
          <div className="boss-hud" aria-label={`보스 ${boss.name} 체력 ${Math.ceil(boss.hp)} / ${boss.maxHp}`}>
            <span>{boss.name} · BOSS</span>
            <i><b style={{ width: `${Math.max(0, boss.hp / boss.maxHp) * 100}%` }} /></i>
          </div>
        )}
      </header>

      {snapshot?.warning !== undefined && (
        <div className="boss-warning" role="alert">
          <strong>{snapshot.warning.label}</strong>
          <span>{LANE_LABELS[snapshot.warning.lane]} · {(snapshot.warning.remainingMs / 1000).toFixed(1)}초 후 발동</span>
        </div>
      )}

      <section className="battle-bottom-hud" aria-label="전투 조작">
        <div className="skill-row">
          {heroIds.map((heroId) => {
            const hero = getHeroById(heroId);
            const skill = hero === undefined ? undefined : getSkillById(hero.activeSkillId);
            const squad = snapshot?.squads.find(
              (candidate) => candidate.side === "ally" && candidate.heroId === heroId,
            );
            const energy = Math.floor(squad?.energy ?? 0);
            const lane = squad?.lane ?? LANES.find((candidate) => battleFormation[candidate] === heroId) ?? "center";
            const canCast = isRunning && energy >= (squad?.maxEnergy ?? 100) && squad?.alive !== false;

            return (
              <article className="battle-skill-card" key={heroId}>
                <button
                  type="button"
                  className={canCast ? "skill-ready" : ""}
                  disabled={!canCast}
                  onClick={() => {
                    if (skill?.target === "selected_lane_enemies") {
                      setOrderMode(null);
                      setSkillTargetHeroId(heroId);
                    } else {
                      dispatch({ type: "use-skill", heroId });
                    }
                  }}
                  aria-label={`${hero?.name ?? "장수"} 스킬 ${skill?.name ?? "장수 스킬"}, 기력 ${energy}`}
                >
                  <span aria-hidden="true">{hero?.name.slice(0, 1) ?? "將"}</span>
                  <strong>{skill?.name ?? "장수 스킬"}</strong>
                  <i><b style={{ width: `${Math.min(100, energy)}%` }} /></i>
                  <small>{energy}/100</small>
                </button>
                <div className="lane-move-controls" aria-label={`${hero?.name ?? "장수"} 전선 이동`}>
                  {adjacentLanes(lane).map((targetLane) => (
                    <button
                      type="button"
                      key={targetLane}
                      disabled={!isRunning || (squad?.movementRemaining ?? 0) <= 0}
                      onClick={() => dispatch({ type: "move-lane", heroId, lane: targetLane })}
                      aria-label={`${hero?.name ?? "장수"} ${LANE_LABELS[targetLane]}으로 이동`}
                    >
                      {LANES.indexOf(targetLane) < LANES.indexOf(lane) ? "←" : "→"}
                    </button>
                  ))}
                </div>
              </article>
            );
          })}

          <button
            type="button"
            className="order-button"
            disabled={!isRunning || commandPoints <= 0}
            onClick={() => {
              setSkillTargetHeroId(null);
              setOrderMode(orderMode === null ? "all-charge" : null);
            }}
            aria-expanded={orderMode !== null}
            aria-label={`군령 선택, 남은 군령 ${commandPoints}점`}
          >
            <span aria-hidden="true">軍</span>
            <strong>군령</strong>
            <small>{commandPoints}/{save.currentRun?.selectedBoonIds.includes("extra-command-point") ? 3 : 2}</small>
          </button>
        </div>

        <div className="battle-control-row">
          <button
            type="button"
            aria-pressed={snapshot?.autoSkill ?? save.settings.autoSkill}
            onClick={() => dispatch({
              type: "set-auto-skill",
              enabled: !(snapshot?.autoSkill ?? save.settings.autoSkill),
            })}
          >
            자동 스킬 {snapshot?.autoSkill ?? save.settings.autoSkill ? "ON" : "OFF"}
          </button>
          <button
            type="button"
            onClick={() => dispatch({ type: "set-speed", speed: snapshot?.speed === 2 ? 1 : 2 })}
            aria-label={`전투 속도 ${snapshot?.speed ?? 1}배, 누르면 전환`}
          >
            {(snapshot?.speed ?? 1)}× 속도
          </button>
          <button type="button" onClick={openPauseMenu}>
            일시정지
          </button>
        </div>
      </section>

      {skillTargetHeroId !== null && (
        <PixelFrame
          className="order-picker"
          role="dialog"
          aria-label="필살기 대상 전선 선택"
        >
          <header>
            <div>
              <span>{getHeroById(skillTargetHeroId)?.name ?? "장수"}</span>
              <h2>필살기를 사용할 전선을 고르세요</h2>
            </div>
            <button
              type="button"
              onClick={() => setSkillTargetHeroId(null)}
              aria-label="필살기 대상 선택 닫기"
            >
              ×
            </button>
          </header>
          <div className="order-targets">
            <p>생존한 적이 있는 전선만 선택할 수 있습니다.</p>
            {LANES.map((lane) => {
              const hasLivingEnemy = snapshot?.squads.some(
                (squad) => squad.side === "enemy" && squad.alive && squad.lane === lane,
              ) ?? false;
              return (
                <button
                  type="button"
                  key={lane}
                  disabled={!hasLivingEnemy}
                  onClick={() => {
                    dispatch({ type: "use-skill", heroId: skillTargetHeroId, lane });
                    setSkillTargetHeroId(null);
                  }}
                >
                  {LANE_LABELS[lane]}
                </button>
              );
            })}
          </div>
        </PixelFrame>
      )}

      {orderMode !== null && (
        <PixelFrame className="order-picker" role="dialog" aria-label="군령 선택">
          <header>
            <div>
              <span>남은 군령 {commandPoints}점</span>
              <h2>군령을 내리십시오</h2>
            </div>
            <button type="button" onClick={() => setOrderMode(null)} aria-label="군령 선택 닫기">×</button>
          </header>
          {orderMode === "all-charge" ? (
            <div className="order-options">
              {(Object.keys(ORDER_COPY) as BattleOrderId[]).map((orderId) => (
                <button
                  type="button"
                  key={orderId}
                  onClick={() => {
                    if (orderId === "all-charge") {
                      dispatchOrder({ type: "use-order", orderId });
                    } else {
                      setOrderMode(orderId);
                    }
                  }}
                >
                  <strong>{ORDER_COPY[orderId].name}</strong>
                  <small>{ORDER_COPY[orderId].description}</small>
                </button>
              ))}
            </div>
          ) : orderMode === "hold" ? (
            <div className="order-targets">
              <p>사수할 전선을 선택하세요.</p>
              {LANES.map((lane) => (
                <button
                  type="button"
                  key={lane}
                  onClick={() => dispatchOrder({ type: "use-order", orderId: "hold", lane })}
                >
                  {LANE_LABELS[lane]}
                </button>
              ))}
            </div>
          ) : (
            <div className="emergency-targets">
              <p>즉시 이동할 장수와 인접 전선을 선택하세요.</p>
              {heroIds.map((heroId) => {
                const hero = getHeroById(heroId);
                const squad = snapshot?.squads.find((candidate) => candidate.heroId === heroId);
                const lane = squad?.lane ?? LANES.find((candidate) => battleFormation[candidate] === heroId) ?? "center";
                return (
                  <div key={heroId}>
                    <strong>{hero?.name ?? "장수"}</strong>
                    {adjacentLanes(lane).map((targetLane) => (
                      <button
                        type="button"
                        key={targetLane}
                        onClick={() => dispatchOrder({
                          type: "use-order",
                          orderId: "emergency-support",
                          heroId,
                          lane: targetLane,
                        })}
                      >
                        {LANE_LABELS[targetLane]}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </PixelFrame>
      )}

      {pauseMenuOpen && (
        <div className="battle-overlay" role="presentation">
          <PixelFrame className="pause-menu" role="dialog" aria-modal="true" aria-label="전투 일시정지">
            <span className="pause-seal" aria-hidden="true">止</span>
            <h2>{confirmAbandon ? "전투를 포기합니까?" : "전투 일시정지"}</h2>
            <p>
              {confirmAbandon
                ? "현재 전투를 끝내고 메인으로 돌아갑니다."
                : `경과 시간 ${formatClock(snapshot?.elapsedMs ?? 0)} · ${stage?.name ?? "전장"}`}
            </p>
            {confirmAbandon ? (
              <div className="pause-actions">
                <PixelButton variant="secondary" onClick={() => setConfirmAbandon(false)}>취소</PixelButton>
                <PixelButton variant="primary" onClick={abandonBattle}>포기</PixelButton>
              </div>
            ) : (
              <div className="pause-actions pause-actions-stack">
                <PixelButton variant="primary" onClick={resumeBattle}>전투 계속</PixelButton>
                <PixelButton variant="secondary" onClick={restartBattle}>처음부터 재시작</PixelButton>
                <PixelButton variant="ghost" onClick={() => setConfirmAbandon(true)}>전투 포기</PixelButton>
              </div>
            )}
          </PixelFrame>
        </div>
      )}

      {debug && (
        <aside className="battle-debug-panel" aria-label="전투 디버그 도구">
          <strong>DEBUG</strong>
          <button
            type="button"
            onClick={() => {
              updateSave((current) => current.currentRun === undefined
                ? current
                : {
                    ...current,
                    currentRun: {
                      ...current.currentRun,
                      currentStageIndex: 10,
                      phase: "battle",
                      status: "active",
                      pendingBoonIds: [],
                    },
                  });
              setBattleStage("chapter-1-stage-10");
              restartBattle();
            }}
          >
            장각 연습
          </button>
          <button type="button" onClick={() => dispatch({ type: "debug-victory" })}>
            즉시 승리
          </button>
        </aside>
      )}

      <p className="battle-live-summary sr-only" aria-live="polite">
        {snapshot === null
          ? "전투 준비 중"
          : snapshot.status !== "running"
            ? `전투 ${snapshot.status}`
            : snapshot.warning === undefined
              ? "전투 진행 중"
              : `${snapshot.warning.label} 경고`}
      </p>
    </main>
  );
}
