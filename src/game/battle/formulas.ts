import type {
  BattleStats,
  DamageType,
  HeroDefinition,
  OwnedHero,
  StatKey,
  TroopType,
} from "@/types";
import type { EquipmentDefinition } from "@/types";
import type { RandomSource } from "@/game/rng";
import {
  DAMAGE_VARIANCE_MAX,
  DAMAGE_VARIANCE_MIN,
  TROOP_ADVANTAGE_DAMAGE_MULTIPLIER,
  TROOP_DISADVANTAGE_DAMAGE_MULTIPLIER,
} from "./config";

const TROOP_COUNTER: Readonly<Record<TroopType, TroopType>> = {
  spear: "cavalry",
  cavalry: "archer",
  archer: "infantry",
  infantry: "spear",
};

export interface DamageCalculationInput {
  attack: number;
  defense: number;
  skillMultiplier: number;
  skillPowerMultiplier?: number;
  attackerTroopType: TroopType;
  defenderTroopType: TroopType;
  damageType: DamageType;
  critRate: number;
  critDamage: number;
  outgoingMultiplier?: number;
  incomingMultiplier?: number;
}

export interface DamageCalculationResult {
  amount: number;
  critical: boolean;
  variance: number;
  troopMultiplier: number;
  defenseFactor: number;
}

export function hasTroopAdvantage(
  attacker: TroopType,
  defender: TroopType,
): boolean {
  return TROOP_COUNTER[attacker] === defender;
}

export function troopDamageMultiplier(
  attacker: TroopType,
  defender: TroopType,
): number {
  if (hasTroopAdvantage(attacker, defender)) {
    return TROOP_ADVANTAGE_DAMAGE_MULTIPLIER;
  }
  if (hasTroopAdvantage(defender, attacker)) {
    return TROOP_DISADVANTAGE_DAMAGE_MULTIPLIER;
  }
  return 1;
}

export function calculateDamage(
  input: DamageCalculationInput,
  rng: RandomSource,
): DamageCalculationResult {
  const variance = rng.between(DAMAGE_VARIANCE_MIN, DAMAGE_VARIANCE_MAX);
  const critical = rng.chance(Math.max(0, Math.min(1, input.critRate)));
  const isTrueDamage = input.damageType === "true";
  const defenseFactor = isTrueDamage
    ? 1
    : 100 / (100 + Math.max(0, input.defense));
  const troopMultiplier = isTrueDamage
    ? 1
    : troopDamageMultiplier(input.attackerTroopType, input.defenderTroopType);
  const critMultiplier = critical ? Math.max(1, input.critDamage) : 1;
  const amount = Math.max(
    1,
    Math.floor(
      Math.max(0, input.attack) *
        Math.max(0, input.skillMultiplier) *
        Math.max(0, input.skillPowerMultiplier ?? 1) *
        defenseFactor *
        troopMultiplier *
        variance *
        critMultiplier *
        Math.max(0, input.outgoingMultiplier ?? 1) *
        Math.max(0, input.incomingMultiplier ?? 1),
    ),
  );

  return { amount, critical, variance, troopMultiplier, defenseFactor };
}

export function calculateHealing(
  attack: number,
  healMultiplier: number,
  skillPower: number,
): number {
  return Math.max(
    1,
    Math.floor(
      Math.max(0, attack) *
        Math.max(0, healMultiplier) *
        Math.max(0, skillPower),
    ),
  );
}

const STAT_KEYS = [
  "maxHp",
  "attack",
  "defense",
  "attackIntervalMs",
  "range",
  "moveSpeed",
  "critRate",
  "critDamage",
  "skillPower",
] as const satisfies readonly StatKey[];

export function calculateHeroStats(
  definition: HeroDefinition,
  owned: OwnedHero,
  equipment: readonly EquipmentDefinition[] = [],
): BattleStats {
  const levelOffset = Math.max(0, owned.level - 1);
  const stats: BattleStats = { ...definition.baseStats };

  for (const key of STAT_KEYS) {
    stats[key] += (definition.growthPerLevel[key] ?? 0) * levelOffset;
    for (const item of equipment) {
      stats[key] += item.baseStats[key] ?? 0;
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
