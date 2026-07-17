import { getEquipmentById, getHeroById } from "@/data";
import { calculateHeroStats } from "@/game/battle/formulas";
import type {
  BattleStats,
  EffectDefinition,
  GameSave,
  OwnedEquipment,
} from "@/types";
import { resolveEquipmentStats } from "./equipment-service";

const EFFECT_STAR_SCALABLE_PARAMS = new Set([
  "damageRate",
  "attackRate",
  "attackSpeedRate",
  "healingRate",
  "shieldRate",
  "stunBonusMs",
  "durationBonusMs",
  "energy",
  "extraSlashRate",
]);

function ownedEquipmentForHero(
  save: Readonly<GameSave>,
  heroId: string,
): OwnedEquipment[] {
  const hero = save.heroes[heroId];
  if (hero === undefined) return [];
  const uids = new Set(
    Object.values(hero.equipped).filter(
      (uid): uid is string => uid !== undefined,
    ),
  );
  return save.equipment.filter((item) => uids.has(item.uid));
}

function scaledEffect(
  effect: EffectDefinition,
  stars: number,
): EffectDefinition {
  const starMultiplier = 1 + Math.max(0, stars - 1) * 0.08;
  return {
    ...effect,
    params: Object.fromEntries(
      Object.entries(effect.params).map(([key, value]) => [
        key,
        typeof value === "number" && EFFECT_STAR_SCALABLE_PARAMS.has(key)
          ? value * starMultiplier
          : value,
      ]),
    ),
  };
}

export function resolveOwnedEquipmentEffects(
  save: Readonly<GameSave>,
  heroId: string,
): EffectDefinition[] {
  return ownedEquipmentForHero(save, heroId).flatMap((owned) => {
    const definition = getEquipmentById(owned.equipmentId);
    if (definition === undefined) return [];
    const effects = [...definition.effects];
    if (
      definition.exclusiveHeroId === heroId &&
      definition.exclusiveEffects !== undefined
    ) {
      effects.push(...definition.exclusiveEffects);
    }
    return effects.map((effect) => scaledEffect(effect, owned.stars));
  });
}

export function calculateOwnedHeroBattleStats(
  save: Readonly<GameSave>,
  heroId: string,
): BattleStats | undefined {
  const definition = getHeroById(heroId);
  const ownedHero = save.heroes[heroId];
  if (definition === undefined || ownedHero === undefined) return undefined;

  const stats = calculateHeroStats(definition, ownedHero);
  const heroStarMultiplier = 1 + Math.max(0, ownedHero.stars - 1) * 0.08;
  stats.maxHp *= heroStarMultiplier;
  stats.attack *= heroStarMultiplier;
  stats.defense *= heroStarMultiplier;
  stats.skillPower *= 1 + Math.max(0, ownedHero.stars - 1) * 0.03;

  for (const ownedEquipment of ownedEquipmentForHero(save, heroId)) {
    const item = getEquipmentById(ownedEquipment.equipmentId);
    if (item === undefined) continue;
    const equipmentStats = resolveEquipmentStats(item, ownedEquipment);
    for (const rawKey of Object.keys(equipmentStats)) {
      const key = rawKey as keyof BattleStats;
      const value = equipmentStats[key];
      if (value !== undefined) stats[key] += value;
    }
  }

  for (const effect of resolveOwnedEquipmentEffects(save, heroId)) {
    if (effect.id === "melee-range-up") {
      stats.range += Number(effect.params.range ?? 0);
    }
  }

  stats.maxHp = Math.max(1, Math.round(stats.maxHp));
  stats.attack = Math.max(1, stats.attack);
  stats.defense = Math.max(0, stats.defense);
  stats.attackIntervalMs = Math.max(100, stats.attackIntervalMs);
  stats.range = Math.max(1, stats.range);
  stats.moveSpeed = Math.max(0, stats.moveSpeed);
  stats.critRate = Math.max(0, Math.min(1, stats.critRate));
  stats.critDamage = Math.max(1, stats.critDamage);
  stats.skillPower = Math.max(0, stats.skillPower);
  return stats;
}

export function calculateOwnedHeroPower(
  save: Readonly<GameSave>,
  heroId: string,
): number {
  const stats = calculateOwnedHeroBattleStats(save, heroId);
  const hero = save.heroes[heroId];
  if (stats === undefined || hero === undefined) return 0;
  return Math.round(
    stats.maxHp * 0.18 +
      stats.attack * 4 +
      stats.defense * 3 +
      hero.activeSkillLevel * 24,
  );
}
