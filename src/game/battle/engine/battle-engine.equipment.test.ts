import { describe, expect, it } from "vitest";
import type { EffectDefinition } from "@/types";
import { BattleEngine } from "./battle-engine";
import { testSetup, testSquad } from "./test-fixtures";

function effect(
  id: string,
  params: Record<string, number>,
): EffectDefinition {
  return { id, trigger: "skill_cast", description: id, params };
}

describe("BattleEngine permanent growth and exclusive equipment", () => {
  it("uses active skill level in actual skill damage", () => {
    const enemy = testSquad("enemy", "enemy", "left", {
      stats: { maxHp: 100_000, attack: 1 },
    });
    const makeGuan = (level: number) => ({
      ...testSquad("guan", "ally", "left", {
        activeSkillId: "azure-dragon-fury",
        stats: { attack: 40, attackIntervalMs: 50 },
      }),
      activeSkillLevel: level,
    });
    const levelOne = new BattleEngine(testSetup({ allies: [makeGuan(1)], enemies: [enemy], seed: 81 }));
    const levelFive = new BattleEngine(testSetup({ allies: [makeGuan(5)], enemies: [enemy], seed: 81 }));
    levelOne.advance(650);
    levelFive.advance(650);
    const beforeOne = levelOne.getSnapshot().squads.enemy.hp;
    const beforeFive = levelFive.getSnapshot().squads.enemy.hp;
    levelOne.dispatch({ type: "cast_skill", squadId: "guan" });
    levelFive.dispatch({ type: "cast_skill", squadId: "guan" });
    expect(beforeFive - levelFive.getSnapshot().squads.enemy.hp).toBeGreaterThan(
      beforeOne - levelOne.getSnapshot().squads.enemy.hp,
    );
  });

  it("applies paired swords healing and duration bonuses to Liu Bei", () => {
    const liuBei = {
      ...testSquad("liu", "ally", "left", {
        activeSkillId: "benevolent-resolve",
        stats: { maxHp: 5_000, attack: 100, attackIntervalMs: 50 },
      }),
      equipmentEffects: [
        effect("healing-power-up", { healingRate: 0.1 }),
        effect("benevolent-resolve-exclusive", {
          healingRate: 0.15,
          durationBonusMs: 2_000,
        }),
      ],
    };
    const enemy = testSquad("enemy", "enemy", "left", {
      stats: { maxHp: 50_000, attack: 50, attackIntervalMs: 50 },
    });
    const engine = new BattleEngine(testSetup({ allies: [liuBei], enemies: [enemy] }));
    engine.advance(650);
    const before = engine.getSnapshot().squads.liu.hp;
    engine.dispatch({ type: "cast_skill", squadId: "liu" });
    const after = engine.getSnapshot().squads.liu;
    expect(after.hp - before).toBe(162);
    expect(after.statuses).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          stackKey: "benevolent-resolve-attack",
          expiresAtMs: 8_650,
        }),
      ]),
    );
  });

  it("applies Zhang Fei's longer stun and post-cast shield", () => {
    const zhangFei = {
      ...testSquad("zhang", "ally", "left", {
        activeSkillId: "zhang-fei-roar",
        stats: { maxHp: 1_000, attack: 20, attackIntervalMs: 50 },
      }),
      equipmentEffects: [
        effect("zhang-fei-roar-exclusive", {
          stunBonusMs: 500,
          shieldRate: 0.12,
        }),
      ],
    };
    const enemy = testSquad("enemy", "enemy", "left", {
      stats: { maxHp: 50_000, attack: 1 },
    });
    const engine = new BattleEngine(testSetup({ allies: [zhangFei], enemies: [enemy] }));
    engine.advance(650);
    engine.dispatch({ type: "cast_skill", squadId: "zhang" });
    expect(engine.getSnapshot().squads.zhang.shield).toBe(120);
    expect(engine.getSnapshot().squads.enemy.statuses).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "stun", expiresAtMs: 2_650 }),
      ]),
    );
  });

  it("restores Guan Yu energy when the exclusive skill defeats an enemy", () => {
    const guanYu = {
      ...testSquad("guan", "ally", "left", {
        activeSkillId: "azure-dragon-fury",
        stats: { attack: 50, attackIntervalMs: 50 },
      }),
      equipmentEffects: [
        effect("azure-dragon-exclusive", {
          energy: 20,
          multiKillThreshold: 2,
          extraSlashRate: 0.5,
        }),
      ],
    };
    const enemy = testSquad("enemy", "enemy", "left", {
      stats: { maxHp: 800, attack: 1 },
    });
    const engine = new BattleEngine(testSetup({ allies: [guanYu], enemies: [enemy], seed: 91 }));
    engine.advance(650);
    expect(engine.dispatch({ type: "cast_skill", squadId: "guan" })).toEqual({ accepted: true });
    expect(engine.getSnapshot().squads.enemy.alive).toBe(false);
    expect(engine.getSnapshot().squads.guan.energy).toBe(20);
  });
});
