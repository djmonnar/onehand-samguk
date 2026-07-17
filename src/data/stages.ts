import type {
  BattleStats,
  EnemySquadDefinition,
  Lane,
  Reward,
  StageDefinition,
  StageType,
  TroopType,
} from "@/types";
import { HERO_IDS } from "./heroes";

const LANES: readonly Lane[] = ["left", "center", "right"];
const TROOP_ROTATION: readonly TroopType[] = ["infantry", "spear", "cavalry", "archer"];

const STAGE_NAMES = [
  "황건 척후대",
  "들판의 봉기",
  "폐촌 구원",
  "황건 궁수대",
  "협곡의 매복",
  "창병 방어진",
  "낙양 진군",
  "황건 정예대",
  "태평도의 제단",
  "천공장군 장각",
] as const;

function enemyRange(troopType: TroopType, isBoss: boolean): number {
  if (isBoss) {
    return 180;
  }
  if (troopType === "archer") {
    return 170;
  }
  if (troopType === "spear") {
    return 66;
  }
  return troopType === "cavalry" ? 58 : 54;
}

function enemyStats(
  stageIndex: number,
  lane: Lane,
  type: StageType,
  troopType: TroopType,
  isBoss: boolean,
): BattleStats {
  const laneOffset = lane === "center" ? 1.08 : 1;
  const rankMultiplier = type === "boss" ? 1.55 : type === "elite" ? 1.22 : 1;
  const scale = laneOffset * rankMultiplier;

  return {
    maxHp: Math.round((690 + stageIndex * 118) * scale),
    attack: Math.round((61 + stageIndex * 9) * scale),
    defense: Math.round((32 + stageIndex * 5) * scale),
    attackIntervalMs: Math.max(850, 1_250 - stageIndex * 18),
    range: enemyRange(troopType, isBoss),
    moveSpeed: 42 + stageIndex,
    critRate: 0.05 + stageIndex * 0.002,
    critDamage: 1.5,
    skillPower: 1 + stageIndex * 0.01,
  };
}

function createEnemySquads(stageIndex: number, type: StageType): EnemySquadDefinition[] {
  return LANES.map((lane, laneIndex) => {
    const isBoss = type === "boss" && lane === "center";
    const troopType = isBoss
      ? "archer"
      : TROOP_ROTATION[(stageIndex + laneIndex - 1) % TROOP_ROTATION.length];

    return {
      id: `chapter-1-stage-${stageIndex}-enemy-${lane}`,
      name: isBoss ? "장각" : type === "elite" ? `황건 정예 ${laneIndex + 1}` : `황건 부대 ${laneIndex + 1}`,
      lane,
      troopType,
      level: stageIndex + (type === "boss" ? 3 : type === "elite" ? 1 : 0),
      stats: enemyStats(stageIndex, lane, type, troopType, isBoss),
      isElite: type === "elite" || isBoss,
      isBoss,
      ...(isBoss
        ? { heroId: HERO_IDS.zhangJiao, activeSkillId: "yellow-sky-lightning" }
        : {}),
    };
  });
}

export const STAGES: readonly StageDefinition[] = STAGE_NAMES.map((name, zeroIndex) => {
  const index = zeroIndex + 1;
  const type: StageType = index === 10 ? "boss" : index >= 8 ? "elite" : "normal";
  const firstClearRewards: Reward[] = [
    { kind: "currency" as const, currency: "gold" as const, amount: 550 + index * 150 },
    { kind: "currency" as const, currency: "jade" as const, amount: index === 10 ? 300 : 30 },
    { kind: "currency" as const, currency: "playerExp" as const, amount: 25 + index * 5 },
    { kind: "currency" as const, currency: "souls" as const, amount: 10 + index * 2 },
    { kind: "currency" as const, currency: "refineStones" as const, amount: 4 + index },
    {
      kind: "item" as const,
      itemId: "hero-exp-book",
      amount: 2 + Math.floor(index / 3),
    },
  ];

  return {
    id: `chapter-1-stage-${index}`,
    chapterId: "chapter-1",
    index,
    name,
    type,
    staminaCost: 0,
    timeLimitSec: index === 10 ? 90 : type === "elite" ? 70 : 60,
    recommendedPower: 2_700 + index * 620,
    enemySquads: createEnemySquads(index, type),
    firstClearRewards,
    repeatRewards: [
      { kind: "currency", currency: "gold", amount: 380 + index * 95 },
      { kind: "currency", currency: "playerExp", amount: 15 + index * 3 },
      { kind: "currency", currency: "souls", amount: 3 + index },
      { kind: "currency", currency: "refineStones", amount: 2 + Math.floor(index / 2) },
      { kind: "item", itemId: "hero-exp-book", amount: 1 },
    ],
    ...(index === 10
      ? {
          bossHeroId: HERO_IDS.zhangJiao,
          bossHint: "황천의 낙뢰 경고 전선을 피하고, 황건의 광신 시전을 기절로 끊으세요.",
        }
      : {}),
  };
});

export const STAGE_BY_ID = Object.fromEntries(
  STAGES.map((stage) => [stage.id, stage]),
) as Readonly<Record<string, StageDefinition>>;

export const stageMap = STAGE_BY_ID;

export function getStageById(id: string): StageDefinition | undefined {
  return STAGE_BY_ID[id];
}

export function getStageByIndex(index: number): StageDefinition | undefined {
  return STAGES[index - 1];
}
