import { describe, expect, it } from "vitest";
import type { BattleEvent } from "../contracts";
import { BattleEngine } from "./battle-engine";
import { testSetup, testSquad } from "./test-fixtures";

function damageBy(events: BattleEvent[], sourceId: string, skillId?: string): number {
  const event = events.find(
    (candidate): candidate is Extract<BattleEvent, { type: "damage_resolved" }> =>
      candidate.type === "damage_resolved" &&
      candidate.sourceId === sourceId &&
      candidate.skillId === skillId,
  );
  return event?.amount ?? 0;
}

describe("BattleEngine expedition boons", () => {
  it("applies opening energy and one extra command point", () => {
    const engine = new BattleEngine(testSetup({
      activeBoonIds: ["opening-energy", "extra-command-point"],
    }));

    expect(engine.getSnapshot().squads["ally-left"].energy).toBe(25);
    expect(engine.getSnapshot().squads["enemy-left"].energy).toBe(0);
    expect(engine.getSnapshot().commandPoints).toBe(3);
  });

  it("increases the first cavalry charge and spear damage against cavalry", () => {
    const cavalry = testSquad("ally", "ally", "left", {
      troopType: "cavalry",
      stats: { attack: 100 },
    });
    const infantry = testSquad("enemy", "enemy", "left", {
      troopType: "infantry",
      stats: { maxHp: 10_000, attack: 1 },
    });
    const normalCharge = new BattleEngine(testSetup({ allies: [cavalry], enemies: [infantry], seed: 44 }));
    const boostedCharge = new BattleEngine(testSetup({
      allies: [cavalry],
      enemies: [infantry],
      seed: 44,
      activeBoonIds: ["cavalry-first-charge-up"],
    }));
    normalCharge.drainEvents();
    boostedCharge.drainEvents();
    normalCharge.advance(50);
    boostedCharge.advance(50);
    expect(damageBy(boostedCharge.drainEvents(), "ally")).toBeGreaterThan(
      damageBy(normalCharge.drainEvents(), "ally"),
    );

    const spear = testSquad("ally", "ally", "left", {
      troopType: "spear",
      stats: { attack: 100 },
    });
    const cavalryEnemy = testSquad("enemy", "enemy", "left", {
      troopType: "cavalry",
      stats: { maxHp: 10_000, attack: 1 },
    });
    const normalSpear = new BattleEngine(testSetup({ allies: [spear], enemies: [cavalryEnemy], seed: 55 }));
    const boostedSpear = new BattleEngine(testSetup({
      allies: [spear],
      enemies: [cavalryEnemy],
      seed: 55,
      activeBoonIds: ["spear-anti-cavalry-up"],
    }));
    normalSpear.drainEvents();
    boostedSpear.drainEvents();
    normalSpear.advance(50);
    boostedSpear.advance(50);
    expect(damageBy(boostedSpear.drainEvents(), "ally")).toBeGreaterThan(
      damageBy(normalSpear.drainEvents(), "ally"),
    );
  });

  it("boosts skill damage and applies post-cast attack speed", () => {
    const guanYu = testSquad("guan", "ally", "left", {
      activeSkillId: "azure-dragon-fury",
      stats: { attack: 40, attackIntervalMs: 50 },
    });
    const enemy = testSquad("enemy", "enemy", "left", {
      stats: { maxHp: 100_000, attack: 1 },
    });
    const normal = new BattleEngine(testSetup({ allies: [guanYu], enemies: [enemy], seed: 66 }));
    const boosted = new BattleEngine(testSetup({
      allies: [guanYu],
      enemies: [enemy],
      seed: 66,
      activeBoonIds: ["all-skill-damage-up", "post-skill-haste"],
    }));
    normal.advance(650);
    boosted.advance(650);
    normal.drainEvents();
    boosted.drainEvents();
    expect(normal.dispatch({ type: "cast_skill", squadId: "guan" })).toEqual({ accepted: true });
    expect(boosted.dispatch({ type: "cast_skill", squadId: "guan" })).toEqual({ accepted: true });

    expect(damageBy(boosted.drainEvents(), "guan", "azure-dragon-fury")).toBeGreaterThan(
      damageBy(normal.drainEvents(), "guan", "azure-dragon-fury"),
    );
    expect(boosted.getSnapshot().squads.guan.statuses).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          stackKey: "boon-post-skill-haste",
          multiplier: 1.25,
        }),
      ]),
    );
  });

  it("negates each ally's first fatal hit", () => {
    const ally = testSquad("ally", "ally", "left", {
      stats: { maxHp: 100, attack: 1 },
    });
    const enemy = testSquad("enemy", "enemy", "left", {
      stats: { maxHp: 10_000, attack: 10_000 },
    });
    const engine = new BattleEngine(testSetup({
      allies: [ally],
      enemies: [enemy],
      activeBoonIds: ["fatal-damage-immunity"],
    }));
    engine.advance(50);
    expect(engine.getSnapshot().squads.ally).toMatchObject({
      alive: true,
      hp: 100,
      fatalImmunityUsed: true,
    });
    engine.advance(1_000);
    expect(engine.getSnapshot().squads.ally.alive).toBe(false);
  });

  it("heals the defeating ally by five percent on kill", () => {
    const ally = testSquad("ally", "ally", "left", {
      stats: { maxHp: 100, attack: 10, attackIntervalMs: 50 },
    });
    const enemy = testSquad("enemy", "enemy", "left", {
      stats: { maxHp: 15, attack: 10, attackIntervalMs: 50 },
    });
    const engine = new BattleEngine(testSetup({
      allies: [ally],
      enemies: [enemy],
      seed: 101,
      activeBoonIds: ["heal-on-kill"],
    }));
    engine.drainEvents();
    engine.advance(150);
    const events = engine.drainEvents();
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "heal_resolved", skillId: "boon-heal-on-kill" }),
      ]),
    );
  });
});
