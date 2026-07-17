import { describe, expect, it } from "vitest";
import type { RandomSource } from "@/game/rng";
import { HERO_IDS, getEquipmentById, getHeroById } from "@/data";
import type { OwnedHero } from "@/types";
import {
  calculateDamage,
  calculateHealing,
  calculateHeroStats,
  hasTroopAdvantage,
  troopDamageMultiplier,
} from "./formulas";

function fixedRandom(critical = false): RandomSource {
  return {
    next: () => 0.5,
    between: () => 1,
    int: (min) => min,
    chance: () => critical,
  };
}

describe("battle formulas", () => {
  it("implements the complete four-troop counter cycle", () => {
    expect(hasTroopAdvantage("spear", "cavalry")).toBe(true);
    expect(hasTroopAdvantage("cavalry", "archer")).toBe(true);
    expect(hasTroopAdvantage("archer", "infantry")).toBe(true);
    expect(hasTroopAdvantage("infantry", "spear")).toBe(true);
    expect(troopDamageMultiplier("spear", "cavalry")).toBe(1.25);
    expect(troopDamageMultiplier("cavalry", "spear")).toBe(0.85);
    expect(troopDamageMultiplier("infantry", "infantry")).toBe(1);
  });

  it("applies defense, troop advantage, variance, and critical damage once", () => {
    const normal = calculateDamage(
      {
        attack: 100,
        defense: 100,
        skillMultiplier: 1,
        attackerTroopType: "spear",
        defenderTroopType: "cavalry",
        damageType: "physical",
        critRate: 0,
        critDamage: 1.5,
      },
      fixedRandom(false),
    );
    const critical = calculateDamage(
      {
        attack: 100,
        defense: 100,
        skillMultiplier: 1,
        attackerTroopType: "spear",
        defenderTroopType: "cavalry",
        damageType: "physical",
        critRate: 1,
        critDamage: 1.5,
      },
      fixedRandom(true),
    );

    expect(normal).toMatchObject({
      amount: 62,
      critical: false,
      defenseFactor: 0.5,
      troopMultiplier: 1.25,
    });
    expect(critical.amount).toBe(93);
  });

  it("lets true damage ignore defense and troop relationships", () => {
    const result = calculateDamage(
      {
        attack: 100,
        defense: 99_999,
        skillMultiplier: 2,
        attackerTroopType: "cavalry",
        defenderTroopType: "spear",
        damageType: "true",
        critRate: 0,
        critDamage: 1.5,
      },
      fixedRandom(false),
    );

    expect(result.amount).toBe(200);
    expect(result.defenseFactor).toBe(1);
    expect(result.troopMultiplier).toBe(1);
  });

  it("calculates healing without RNG", () => {
    expect(calculateHealing(112, 1.3, 1)).toBe(145);
    expect(calculateHealing(0, 0, 0)).toBe(1);
  });

  it("combines hero growth and equipped flat stats", () => {
    const hero = getHeroById(HERO_IDS.liuBei);
    const weapon = getEquipmentById("iron-sword");
    const armor = getEquipmentById("leather-armor");
    expect(hero).toBeDefined();
    expect(weapon).toBeDefined();
    expect(armor).toBeDefined();
    const owned: OwnedHero = {
      heroId: HERO_IDS.liuBei,
      level: 2,
      exp: 0,
      stars: 1,
      shards: 0,
      activeSkillLevel: 1,
      passiveSkillLevels: {},
      equipped: {},
      obtainedAt: "2026-07-16T00:00:00.000Z",
    };

    const stats = calculateHeroStats(hero!, owned, [weapon!, armor!]);
    expect(stats.maxHp).toBe(1_444);
    expect(stats.attack).toBe(134);
    expect(stats.defense).toBe(91);
  });
});
