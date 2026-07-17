import { getHeroById } from "@/data";
import type {
  Formation,
  GameSave,
  Lane,
  StageDefinition,
} from "@/types";
import { DEFAULT_BATTLE_SEED, LANE_ORDER } from "./config";
import type { BattleSetup, SquadBlueprint } from "./contracts";
import { deriveSeed } from "@/game/rng";
import {
  calculateOwnedHeroBattleStats,
  resolveOwnedEquipmentEffects,
} from "@/services/combat-stats-service";

export interface CreateBattleSetupOptions {
  save: GameSave;
  formation: Formation;
  stage: StageDefinition;
  seed?: number;
  debug?: boolean;
}

function createAllyBlueprint(
  save: GameSave,
  formation: Formation,
  lane: Lane,
  activeBoonIds: readonly string[],
): SquadBlueprint {
  const heroId = formation[lane];
  if (heroId === null) {
    throw new Error(`Cannot create a battle with an empty ${lane} lane`);
  }

  const definition = getHeroById(heroId);
  const owned = save.heroes[heroId];
  if (definition === undefined || owned === undefined) {
    throw new Error(`Formation hero is unavailable: ${heroId}`);
  }

  const stats = calculateOwnedHeroBattleStats(save, heroId);
  if (stats === undefined) {
    throw new Error(`Cannot resolve battle stats for hero: ${heroId}`);
  }
  if (activeBoonIds.includes("archer-attack-up") && definition.troopType === "archer") {
    stats.attack *= 1.2;
  }
  if (activeBoonIds.includes("infantry-max-hp-up") && definition.troopType === "infantry") {
    stats.maxHp *= 1.25;
  }
  if (activeBoonIds.includes("critical-rate-up")) {
    stats.critRate = Math.min(1, stats.critRate + 0.1);
  }
  if (activeBoonIds.includes("critical-damage-up")) {
    stats.critDamage += 0.3;
  }

  return {
    id: `ally-${heroId}`,
    name: definition.name,
    team: "ally",
    heroId,
    lane,
    troopType: definition.troopType,
    stats,
    activeSkillId: definition.activeSkillId,
    activeSkillLevel: owned.activeSkillLevel,
    equipmentEffects: resolveOwnedEquipmentEffects(save, heroId),
  };
}

function createEnemyBlueprint(
  enemy: StageDefinition["enemySquads"][number],
): SquadBlueprint {
  return {
    id: enemy.id,
    name: enemy.name,
    team: "enemy",
    lane: enemy.lane,
    troopType: enemy.troopType,
    stats: { ...enemy.stats },
    ...(enemy.heroId === undefined ? {} : { heroId: enemy.heroId }),
    ...(enemy.activeSkillId === undefined
      ? {}
      : { activeSkillId: enemy.activeSkillId }),
    ...(enemy.isElite === undefined ? {} : { isElite: enemy.isElite }),
    ...(enemy.isBoss === undefined ? {} : { isBoss: enemy.isBoss }),
  };
}

export function createBattleSetup({
  save,
  formation,
  stage,
  seed,
  debug = false,
}: CreateBattleSetupOptions): BattleSetup {
  const formationHeroIds = LANE_ORDER.map((lane) => formation[lane]);
  if (
    formationHeroIds.some((heroId) => heroId === null) ||
    new Set(formationHeroIds).size !== LANE_ORDER.length
  ) {
    throw new Error("Battle formation requires three unique heroes");
  }

  const activeBoonIds = save.currentRun?.status === "active"
    ? [...save.currentRun.selectedBoonIds]
    : [];
  const allies = LANE_ORDER.map((lane) =>
    createAllyBlueprint(save, formation, lane, activeBoonIds),
  );
  const enemies = stage.enemySquads.map(createEnemyBlueprint);
  const bossSquadId = enemies.find((squad) => squad.isBoss)?.id;

  return {
    stageId: stage.id,
    stageType: stage.type,
    timeLimitMs: stage.timeLimitSec * 1_000,
    seed: seed ?? (save.currentRun === undefined
      ? save.debugRngSeed ?? DEFAULT_BATTLE_SEED
      : deriveSeed(save.currentRun.rngSeed, `battle-${stage.index}`)),
    autoSkill: save.settings.autoSkill,
    debug,
    activeBoonIds,
    allies,
    enemies,
    ...(bossSquadId === undefined ? {} : { bossSquadId }),
  };
}
