import { describe, expect, it } from "vitest";
import type { BattleEvent } from "../contracts";
import { BattleEngine } from "./battle-engine";
import { testSetup, testSquad } from "./test-fixtures";

function bossSetup(options: { zhangFei?: boolean; seed?: number } = {}) {
  const ally = testSquad("ally-center", "ally", "center", {
    ...(options.zhangFei
      ? { activeSkillId: "zhang-fei-roar" }
      : {}),
    stats: {
      maxHp: 100_000,
      attack: options.zhangFei ? 1 : 10,
      attackIntervalMs: options.zhangFei ? 50 : 1_000,
    },
  });
  const boss = testSquad("zhang-jiao", "enemy", "center", {
    isBoss: true,
    stats: {
      maxHp: 100_000,
      attack: 100,
      attackIntervalMs: 1_000,
      skillPower: 1,
    },
  });
  return testSetup({
    allies: [ally],
    enemies: [boss],
    bossSquadId: boss.id,
    seed: options.seed ?? 92,
  });
}

function eventOfType<Type extends BattleEvent["type"]>(
  events: BattleEvent[],
  type: Type,
): Extract<BattleEvent, { type: Type }> | undefined {
  return events.find(
    (event): event is Extract<BattleEvent, { type: Type }> =>
      event.type === type,
  );
}

describe("BattleEngine Zhang Jiao patterns", () => {
  it("telegraphs lightning for exactly 2500ms and applies its event amount", () => {
    const engine = new BattleEngine(bossSetup());
    engine.drainEvents();
    engine.advance(4_999);
    expect(engine.getSnapshot().bossCast).toBeUndefined();
    engine.advance(1);
    expect(engine.getSnapshot().bossCast).toMatchObject({
      patternId: "yellow-sky-lightning",
      targetLane: "center",
      startedAtMs: 5_000,
      resolvesAtMs: 7_500,
      interruptible: false,
    });
    expect(eventOfType(engine.drainEvents(), "boss_telegraph")).toBeDefined();

    const hpBefore = engine.getSnapshot().squads["ally-center"].hp;
    engine.advance(2_499);
    expect(engine.getSnapshot().squads["ally-center"].hp).toBe(hpBefore);
    engine.advance(1);
    const events = engine.drainEvents();
    const damage = events.find(
      (event): event is Extract<BattleEvent, { type: "damage_resolved" }> =>
        event.type === "damage_resolved" &&
        event.skillId === "yellow-sky-lightning",
    );

    expect(damage).toBeDefined();
    expect(engine.getSnapshot().squads["ally-center"].hp).toBe(
      hpBefore - (damage?.amount ?? 0),
    );
    expect(engine.getSnapshot().squads["ally-center"].statuses).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: "stun" })]),
    );
  });

  it("allows a completed relocation to evade lightning", () => {
    const engine = new BattleEngine(bossSetup());
    engine.advance(5_000);
    engine.drainEvents();
    expect(
      engine.dispatch({
        type: "move_squad",
        squadId: "ally-center",
        toLane: "left",
      }),
    ).toEqual({ accepted: true });
    const hpBefore = engine.getSnapshot().squads["ally-center"].hp;
    engine.advance(2_500);
    const events = engine.drainEvents();

    expect(engine.getSnapshot().squads["ally-center"].lane).toBe("left");
    expect(engine.getSnapshot().squads["ally-center"].hp).toBe(hpBefore);
    expect(
      events.some(
        (event) =>
          event.type === "damage_resolved" &&
          event.skillId === "yellow-sky-lightning",
      ),
    ).toBe(false);
  });

  it("lets defend mitigate lightning with the same RNG roll", () => {
    const normal = new BattleEngine(bossSetup({ seed: 177 }));
    const guarded = new BattleEngine(bossSetup({ seed: 177 }));
    normal.advance(5_000);
    guarded.advance(5_000);
    guarded.dispatch({
      type: "use_order",
      order: "defend",
      targetLane: "center",
    });
    normal.drainEvents();
    guarded.drainEvents();
    normal.advance(2_500);
    guarded.advance(2_500);

    const findLightning = (engine: BattleEngine) =>
      engine
        .drainEvents()
        .find(
          (event): event is Extract<BattleEvent, { type: "damage_resolved" }> =>
            event.type === "damage_resolved" &&
            event.skillId === "yellow-sky-lightning",
        );
    const normalDamage = findLightning(normal)?.amount;
    const guardedDamage = findLightning(guarded)?.amount;
    expect(normalDamage).toBeDefined();
    expect(guardedDamage).toBeLessThan(normalDamage ?? 0);
    expect(guardedDamage).toBeLessThanOrEqual(
      Math.floor((normalDamage ?? 0) * 0.65) + 1,
    );
  });

  it("resolves fanaticism after its warning as a non-stacking speed buff", () => {
    const engine = new BattleEngine(bossSetup());
    engine.drainEvents();
    engine.advance(13_500);
    expect(engine.getSnapshot().bossCast).toMatchObject({
      patternId: "yellow-turban-fanaticism",
      startedAtMs: 13_500,
      resolvesAtMs: 15_500,
      interruptible: true,
    });
    engine.advance(1_999);
    expect(
      engine.getSnapshot().squads["zhang-jiao"].statuses.some(
        (status) => status.stackKey === "yellow-turban-fanaticism",
      ),
    ).toBe(false);
    engine.advance(1);

    expect(engine.getSnapshot().squads["zhang-jiao"].statuses).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "attack_speed_multiplier",
          multiplier: 1.2,
          expiresAtMs: 23_500,
        }),
      ]),
    );
    expect(
      engine
        .drainEvents()
        .find(
          (event) =>
            event.type === "boss_pattern_resolved" &&
            event.patternId === "yellow-turban-fanaticism",
        ),
    ).toMatchObject({ patternId: "yellow-turban-fanaticism" });
  });

  it("lets Zhang Fei interrupt fanaticism but not lightning", () => {
    const engine = new BattleEngine(bossSetup({ zhangFei: true }));
    engine.drainEvents();
    engine.advance(5_000);
    expect(engine.getSnapshot().bossCast?.patternId).toBe("yellow-sky-lightning");
    expect(engine.getSnapshot().squads["ally-center"].energy).toBe(100);
    expect(
      engine.dispatch({ type: "cast_skill", squadId: "ally-center" }),
    ).toEqual({ accepted: true });
    expect(engine.getSnapshot().bossCast?.patternId).toBe("yellow-sky-lightning");

    engine.advance(8_500);
    expect(engine.getSnapshot().bossCast?.patternId).toBe(
      "yellow-turban-fanaticism",
    );
    expect(engine.getSnapshot().squads["ally-center"].energy).toBe(100);
    engine.drainEvents();
    expect(
      engine.dispatch({ type: "cast_skill", squadId: "ally-center" }),
    ).toEqual({ accepted: true });

    expect(engine.getSnapshot().bossCast).toBeUndefined();
    expect(
      eventOfType(engine.drainEvents(), "boss_pattern_interrupted"),
    ).toMatchObject({
      patternId: "yellow-turban-fanaticism",
      interruptedById: "ally-center",
    });
    engine.advance(2_000);
    expect(
      engine.getSnapshot().squads["zhang-jiao"].statuses.some(
        (status) => status.stackKey === "yellow-turban-fanaticism",
      ),
    ).toBe(false);
  });
});
