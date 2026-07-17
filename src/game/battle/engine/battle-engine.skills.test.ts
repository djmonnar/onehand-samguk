import { describe, expect, it } from "vitest";
import type { BattleEvent } from "../contracts";
import { BattleEngine } from "./battle-engine";
import { testSetup, testSquad } from "./test-fixtures";

function eventsOfType<Type extends BattleEvent["type"]>(
  events: BattleEvent[],
  type: Type,
): Extract<BattleEvent, { type: Type }>[] {
  return events.filter(
    (event): event is Extract<BattleEvent, { type: Type }> =>
      event.type === type,
  );
}

describe("BattleEngine hero skills and orders", () => {
  it("casts Liu Bei's heal and six-second team attack buff", () => {
    const allies = [
      testSquad("liu-bei", "ally", "left", {
        activeSkillId: "benevolent-resolve",
        stats: { attack: 100, attackIntervalMs: 50, maxHp: 5_000 },
      }),
      testSquad("ally-center", "ally", "center", { stats: { maxHp: 5_000 } }),
      testSquad("ally-right", "ally", "right", { stats: { maxHp: 5_000 } }),
    ];
    const enemies = ["left", "center", "right"].map((lane) =>
      testSquad(`enemy-${lane}`, "enemy", lane as "left" | "center" | "right", {
        stats: { maxHp: 50_000, attack: 50, attackIntervalMs: 50 },
      }),
    );
    const engine = new BattleEngine(testSetup({ allies, enemies }));
    engine.drainEvents();
    engine.advance(650);
    expect(engine.getSnapshot().squads["liu-bei"].energy).toBe(100);
    const hpBefore = Object.fromEntries(
      allies.map((ally) => [ally.id, engine.getSnapshot().squads[ally.id].hp]),
    );

    expect(
      engine.dispatch({ type: "cast_skill", squadId: "liu-bei" }),
    ).toEqual({ accepted: true });
    const snapshot = engine.getSnapshot();
    const heals = eventsOfType(engine.drainEvents(), "heal_resolved");

    expect(snapshot.squads["liu-bei"].energy).toBe(0);
    expect(heals).toHaveLength(3);
    for (const ally of allies) {
      expect(snapshot.squads[ally.id].hp - hpBefore[ally.id]).toBe(130);
      expect(snapshot.squads[ally.id].statuses).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            stackKey: "benevolent-resolve-attack",
            multiplier: 1.15,
            expiresAtMs: 6_650,
          }),
        ]),
      );
    }
  });

  it("uses the same cast path for auto skill", () => {
    const caster = testSquad("liu-bei", "ally", "left", {
      activeSkillId: "benevolent-resolve",
      stats: { attack: 1, attackIntervalMs: 50 },
    });
    const enemy = testSquad("enemy", "enemy", "left", {
      stats: { maxHp: 50_000, attack: 1 },
    });
    const engine = new BattleEngine(
      testSetup({ allies: [caster], enemies: [enemy], autoSkill: true }),
    );
    engine.drainEvents();
    engine.advance(700);
    const events = engine.drainEvents();

    expect(
      eventsOfType(events, "skill_cast").map((event) => event.skillId),
    ).toContain("benevolent-resolve");
    expect(engine.getSnapshot().squads[caster.id].energy).toBe(0);
  });

  it("applies Guan Yu's execute bonus to enemies at or below 25% HP", () => {
    const guanYu = testSquad("ally-guan-yu", "ally", "center", {
      activeSkillId: "azure-dragon-fury",
      stats: { attack: 32, attackIntervalMs: 50 },
    });
    const helper = testSquad("ally-helper", "ally", "center", {
      stats: { attack: 32, attackIntervalMs: 50 },
    });
    const enemy = testSquad("enemy-center", "enemy", "center", {
      stats: { maxHp: 1_000, attack: 1 },
    });
    const engine = new BattleEngine(
      testSetup({ allies: [guanYu, helper], enemies: [enemy], seed: 808 }),
    );
    engine.drainEvents();
    engine.advance(650);
    const before = engine.getSnapshot().squads[enemy.id];
    expect(before.hp / before.maxHp).toBeLessThanOrEqual(0.25);

    expect(
      engine.dispatch({ type: "cast_skill", squadId: guanYu.id }),
    ).toEqual({ accepted: true });
    const skillDamage = eventsOfType(
      engine.drainEvents(),
      "damage_resolved",
    ).find((event) => event.skillId === "azure-dragon-fury");

    expect(skillDamage?.amount).toBeGreaterThanOrEqual(100);
    expect(engine.getSnapshot().squads[enemy.id].hp).toBe(
      before.hp - (skillDamage?.amount ?? 0),
    );
  });

  it("applies and expires Zhang Fei's stun and attack debuff", () => {
    const zhangFei = testSquad("zhang-fei", "ally", "right", {
      activeSkillId: "zhang-fei-roar",
      stats: { attack: 10, attackIntervalMs: 50 },
    });
    const enemy = testSquad("enemy-right", "enemy", "right", {
      stats: { maxHp: 50_000, attack: 1 },
    });
    const engine = new BattleEngine(
      testSetup({ allies: [zhangFei], enemies: [enemy] }),
    );
    engine.advance(650);

    expect(
      engine.dispatch({ type: "cast_skill", squadId: zhangFei.id }),
    ).toEqual({ accepted: true });
    expect(engine.getSnapshot().squads[enemy.id].statuses).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "stun", expiresAtMs: 2_150 }),
        expect.objectContaining({
          kind: "attack_multiplier",
          multiplier: 0.9,
          expiresAtMs: 5_650,
        }),
      ]),
    );

    engine.advance(1_450);
    expect(
      engine.getSnapshot().squads[enemy.id].statuses.some(
        (status) => status.kind === "stun",
      ),
    ).toBe(true);
    engine.advance(50);
    expect(
      engine.getSnapshot().squads[enemy.id].statuses.some(
        (status) => status.kind === "stun",
      ),
    ).toBe(false);
  });

  it("keeps Zhao Yun in his lane, strikes its lowest-HP enemy, and recovers energy", () => {
    const zhaoYun = testSquad("zhao-yun", "ally", "left", {
      activeSkillId: "single-rider-breakthrough",
      stats: { attack: 200, attackIntervalMs: 50 },
    });
    const enemies = [
      testSquad("enemy-left", "enemy", "left", {
        stats: { maxHp: 50_000, attack: 1 },
      }),
      testSquad("enemy-left-low", "enemy", "left", {
        stats: { maxHp: 200, defense: 0, attack: 1 },
      }),
      testSquad("enemy-right-lower", "enemy", "right", {
        stats: { maxHp: 100, defense: 0, attack: 1 },
      }),
    ];
    const engine = new BattleEngine(
      testSetup({ allies: [zhaoYun], enemies, seed: 731 }),
    );
    engine.advance(650);
    engine.drainEvents();

    expect(
      engine.dispatch({ type: "cast_skill", squadId: zhaoYun.id }),
    ).toEqual({ accepted: true });
    const events = engine.drainEvents();

    expect(
      eventsOfType(events, "damage_resolved").find(
        (event) => event.skillId === "single-rider-breakthrough",
      )?.targetId,
    ).toBe("enemy-left-low");
    expect(engine.getSnapshot().squads["enemy-left-low"].alive).toBe(false);
    expect(engine.getSnapshot().squads["enemy-right-lower"].alive).toBe(true);
    expect(engine.getSnapshot().squads[zhaoYun.id].energy).toBe(30);
  });

  it("does not spend Zhao Yun's energy when his current lane has no target", () => {
    const zhaoYun = testSquad("zhao-yun", "ally", "left", {
      activeSkillId: "single-rider-breakthrough",
      stats: { attack: 1, attackIntervalMs: 50 },
    });
    const engine = new BattleEngine(
      testSetup({
        activeBoonIds: ["opening-energy"],
        allies: [zhaoYun],
        enemies: [
          testSquad("enemy-left-fragile", "enemy", "left", {
            stats: { maxHp: 10, defense: 0, attack: 1 },
          }),
          testSquad("enemy-right", "enemy", "right", {
            stats: { maxHp: 50_000, attack: 1 },
          }),
        ],
      }),
    );
    engine.advance(500);

    expect(engine.getSnapshot().squads["enemy-left-fragile"].alive).toBe(false);
    expect(engine.getSnapshot().squads[zhaoYun.id].energy).toBe(100);
    expect(
      engine.dispatch({ type: "cast_skill", squadId: zhaoYun.id }),
    ).toEqual({ accepted: false, reason: "invalid_target" });
    expect(engine.getSnapshot().squads[zhaoYun.id].energy).toBe(100);
  });

  it("applies Zhou Yu's linked fire to the selected lane and scales with skill level", () => {
    const createEngine = (activeSkillLevel: number) =>
      new BattleEngine(
        testSetup({
          seed: 913,
          allies: [
            testSquad("zhou-yu", "ally", "center", {
              activeSkillId: "linked-fire-stratagem",
              activeSkillLevel,
              stats: { attack: 100, attackIntervalMs: 50 },
            }),
            testSquad("ally-right", "ally", "right", {
              stats: { attack: 1, maxHp: 50_000 },
            }),
          ],
          enemies: [
            testSquad("enemy-center", "enemy", "center", {
              stats: { maxHp: 50_000, attack: 1 },
            }),
            testSquad("enemy-right", "enemy", "right", {
              stats: { maxHp: 50_000, attack: 1 },
            }),
          ],
        }),
      );
    const levelOne = createEngine(1);
    const levelFive = createEngine(5);
    levelOne.advance(650);
    levelFive.advance(650);
    levelOne.drainEvents();
    levelFive.drainEvents();

    expect(
      levelOne.dispatch({
        type: "cast_skill",
        squadId: "zhou-yu",
        targetLane: "right",
      }),
    ).toEqual({ accepted: true });
    expect(
      levelFive.dispatch({
        type: "cast_skill",
        squadId: "zhou-yu",
        targetLane: "right",
      }),
    ).toEqual({ accepted: true });
    expect(levelOne.getSnapshot().laneEffects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "damage_over_time",
          lane: "right",
          sourceId: "zhou-yu",
        }),
      ]),
    );
    levelOne.advance(6_000);
    levelFive.advance(6_000);
    const levelOneDamage = eventsOfType(
      levelOne.drainEvents(),
      "damage_resolved",
    ).filter((event) => event.skillId === "linked-fire-stratagem");
    const levelFiveDamage = eventsOfType(
      levelFive.drainEvents(),
      "damage_resolved",
    ).filter((event) => event.skillId === "linked-fire-stratagem");

    expect(levelOneDamage).toHaveLength(6);
    expect(levelOneDamage.every((event) => event.targetId === "enemy-right")).toBe(true);
    expect(levelFiveDamage.reduce((sum, event) => sum + event.amount, 0)).toBeGreaterThan(
      levelOneDamage.reduce((sum, event) => sum + event.amount, 0),
    );
  });

  it("casts Zhang Jiao's lightning on one lane and stuns surviving targets", () => {
    const zhangJiao = testSquad("zhang-jiao", "ally", "left", {
      activeSkillId: "yellow-sky-lightning",
      stats: { attack: 100, attackIntervalMs: 50 },
    });
    const engine = new BattleEngine(
      testSetup({
        allies: [zhangJiao],
        enemies: [
          testSquad("enemy-left", "enemy", "left", {
            stats: { maxHp: 50_000, attack: 1 },
          }),
          testSquad("enemy-center", "enemy", "center", {
            stats: { maxHp: 50_000, attack: 1 },
          }),
        ],
      }),
    );
    engine.advance(650);
    engine.drainEvents();

    expect(
      engine.dispatch({
        type: "cast_skill",
        squadId: zhangJiao.id,
        targetLane: "center",
      }),
    ).toEqual({ accepted: true });
    const events = engine.drainEvents();
    const lightningDamage = eventsOfType(events, "damage_resolved").filter(
      (event) => event.skillId === "yellow-sky-lightning",
    );

    expect(lightningDamage).toHaveLength(1);
    expect(lightningDamage[0]?.targetId).toBe("enemy-center");
    expect(engine.getSnapshot().squads["enemy-center"].statuses).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "stun", expiresAtMs: 1_650 }),
      ]),
    );
  });

  it("spends exactly two order points and expires defend before assault", () => {
    const engine = new BattleEngine(testSetup());
    expect(engine.dispatch({ type: "use_order", order: "assault" })).toEqual({
      accepted: true,
    });
    expect(
      engine.dispatch({ type: "use_order", order: "defend", targetLane: "left" }),
    ).toEqual({ accepted: true });
    expect(engine.getSnapshot().commandPoints).toBe(0);
    expect(engine.dispatch({ type: "use_order", order: "assault" })).toEqual({
      accepted: false,
      reason: "no_command_points",
    });

    engine.advance(4_000);
    expect(engine.getSnapshot().laneEffects).toHaveLength(0);
    expect(
      engine.getSnapshot().squads["ally-left"].statuses.some(
        (status) => status.stackKey === "order-assault-attack",
      ),
    ).toBe(true);
    engine.advance(1_000);
    expect(engine.getSnapshot().squads["ally-left"].statuses).toHaveLength(0);
  });

  it("reduces selected-lane damage by 35% and stops forward movement", () => {
    const allies = [
      testSquad("ally", "ally", "left", {
        stats: { maxHp: 50_000, range: 1, moveSpeed: 100 },
      }),
    ];
    const enemies = [
      testSquad("enemy", "enemy", "left", {
        stats: { maxHp: 50_000, attack: 100, range: 1_000 },
      }),
    ];
    const normal = new BattleEngine(testSetup({ allies, enemies, seed: 55 }));
    const defended = new BattleEngine(testSetup({ allies, enemies, seed: 55 }));
    defended.dispatch({ type: "use_order", order: "defend", targetLane: "left" });
    normal.drainEvents();
    defended.drainEvents();
    normal.advance(50);
    defended.advance(50);

    const normalDamage = eventsOfType(
      normal.drainEvents(),
      "damage_resolved",
    ).find((event) => event.targetId === "ally")?.amount;
    const defendedDamage = eventsOfType(
      defended.drainEvents(),
      "damage_resolved",
    ).find((event) => event.targetId === "ally")?.amount;
    expect(normalDamage).toBeDefined();
    expect(defendedDamage).toBeDefined();
    expect(defendedDamage).toBeGreaterThanOrEqual(
      Math.floor((normalDamage ?? 0) * 0.65),
    );
    expect(defendedDamage).toBeLessThanOrEqual(
      Math.floor((normalDamage ?? 0) * 0.65) + 1,
    );
    expect(defended.getSnapshot().squads.ally.position.y).toBe(468);
  });
});
