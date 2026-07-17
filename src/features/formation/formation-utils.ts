import { getEquipmentById } from "@/data";
import type {
  Formation,
  GameSave,
  Lane,
  TroopType,
} from "@/types";
import { calculateOwnedHeroPower } from "@/services/combat-stats-service";

export const LANE_LABELS: Readonly<Record<Lane, string>> = {
  left: "좌군",
  center: "중군",
  right: "우군",
};

export const TROOP_LABELS: Readonly<Record<TroopType, string>> = {
  infantry: "보병",
  spear: "창병",
  cavalry: "기병",
  archer: "궁병",
};

const COUNTERS: Readonly<Record<TroopType, TroopType>> = {
  infantry: "spear",
  spear: "cavalry",
  cavalry: "archer",
  archer: "infantry",
};

export type Matchup = "advantage" | "disadvantage" | "neutral";

export function getTroopMatchup(
  ally: TroopType,
  enemy: TroopType,
): Matchup {
  if (ally === enemy) {
    return "neutral";
  }
  if (COUNTERS[ally] === enemy) {
    return "advantage";
  }
  if (COUNTERS[enemy] === ally) {
    return "disadvantage";
  }
  return "neutral";
}

export function calculateHeroPower(heroId: string, save: GameSave): number {
  return calculateOwnedHeroPower(save, heroId);
}

export function calculateFormationPower(
  formation: Formation,
  save: GameSave,
): number {
  return Object.values(formation).reduce(
    (sum, heroId) => sum + (heroId === null ? 0 : calculateHeroPower(heroId, save)),
    0,
  );
}

export function equipmentSummary(heroId: string, save: GameSave): string {
  const ownedHero = save.heroes[heroId];
  if (ownedHero === undefined) {
    return "장비 정보 없음";
  }

  const names = Object.values(ownedHero.equipped).flatMap((uid) => {
    const ownedEquipment = save.equipment.find((item) => item.uid === uid);
    const definition = ownedEquipment === undefined
      ? undefined
      : getEquipmentById(ownedEquipment.equipmentId);
    return definition === undefined ? [] : [definition.name];
  });

  return names.length === 0 ? "무구 미장착" : names.join(" · ");
}
