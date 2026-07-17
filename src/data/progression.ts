import type { Rarity } from "@/types";

export const HERO_EXP_BOOK_ITEM_ID = "hero-exp-book";
export const HERO_EXP_BOOK_VALUE = 100;
export const MAX_HERO_LEVEL = 60;
export const MAX_HERO_STARS = 5;
export const MAX_ACTIVE_SKILL_LEVEL = 5;

export const HERO_LEVEL_CAP_BY_STARS: Readonly<Record<number, number>> = {
  1: 20,
  2: 30,
  3: 40,
  4: 50,
  5: 60,
};

export const HERO_PROMOTION_SHARD_COST: Readonly<Record<number, number>> = {
  1: 20,
  2: 40,
  3: 80,
  4: 160,
};

export interface ActiveSkillUpgradeCost {
  gold: number;
  souls: number;
}

export const ACTIVE_SKILL_UPGRADE_COST: Readonly<
  Record<number, ActiveSkillUpgradeCost>
> = {
  1: { gold: 1_000, souls: 20 },
  2: { gold: 2_500, souls: 40 },
  3: { gold: 5_000, souls: 80 },
  4: { gold: 10_000, souls: 160 },
};

export const ACTIVE_SKILL_POWER_PER_LEVEL = 0.1;
export const EQUIPMENT_STAT_GROWTH_PER_LEVEL = 0.04;
export const EQUIPMENT_ENHANCEMENT_REFUND_RATE = 0.5;

export interface EquipmentEnhanceStepCost {
  gold: number;
  refineStones: number;
}

const EQUIPMENT_ENHANCE_GOLD_BASE: Readonly<Record<Rarity, number>> = {
  common: 120,
  advanced: 180,
  rare: 260,
  epic: 400,
  legendary: 650,
};

const EQUIPMENT_ENHANCE_STONE_BASE: Readonly<Record<Rarity, number>> = {
  common: 1,
  advanced: 1,
  rare: 2,
  epic: 3,
  legendary: 5,
};

export function getHeroLevelCap(stars: number): number {
  if (!Number.isInteger(stars)) {
    return 0;
  }
  return HERO_LEVEL_CAP_BY_STARS[stars] ?? 0;
}

/** Experience required to advance from currentLevel to currentLevel + 1. */
export function getHeroExperienceForNextLevel(currentLevel: number): number {
  if (!Number.isInteger(currentLevel) || currentLevel < 1 || currentLevel >= MAX_HERO_LEVEL) {
    return 0;
  }
  return 100 + currentLevel * 25;
}

/** Gold required to advance from currentLevel to currentLevel + 1. */
export function getHeroLevelGoldCost(currentLevel: number): number {
  if (!Number.isInteger(currentLevel) || currentLevel < 1 || currentLevel >= MAX_HERO_LEVEL) {
    return 0;
  }
  return 200 + currentLevel * 100;
}

export function getHeroPromotionShardCost(currentStars: number): number {
  return HERO_PROMOTION_SHARD_COST[currentStars] ?? 0;
}

export function getActiveSkillUpgradeCost(
  currentLevel: number,
): ActiveSkillUpgradeCost | undefined {
  const cost = ACTIVE_SKILL_UPGRADE_COST[currentLevel];
  return cost === undefined ? undefined : { ...cost };
}

export function getActiveSkillPowerMultiplier(level: number): number {
  const normalizedLevel = Math.max(
    1,
    Math.min(MAX_ACTIVE_SKILL_LEVEL, Math.trunc(level)),
  );
  return 1 + (normalizedLevel - 1) * ACTIVE_SKILL_POWER_PER_LEVEL;
}

export function getEquipmentStatMultiplier(level: number): number {
  const normalizedLevel = Math.max(1, Math.trunc(level));
  return 1 + (normalizedLevel - 1) * EQUIPMENT_STAT_GROWTH_PER_LEVEL;
}

/** Cost to advance an equipment item from currentLevel to currentLevel + 1. */
export function getEquipmentEnhanceStepCost(
  rarity: Rarity,
  currentLevel: number,
): EquipmentEnhanceStepCost {
  if (!Number.isInteger(currentLevel) || currentLevel < 1) {
    return { gold: 0, refineStones: 0 };
  }

  return {
    gold: EQUIPMENT_ENHANCE_GOLD_BASE[rarity] * currentLevel,
    refineStones:
      EQUIPMENT_ENHANCE_STONE_BASE[rarity] * Math.ceil(currentLevel / 10),
  };
}
