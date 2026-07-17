import { describe, expect, it } from "vitest";
import type { BattleEvent } from "../contracts";
import { BattleEngine } from "./battle-engine";
import { testSetup, testSquad } from "./test-fixtures";

function damageEvents(events: BattleEvent[]): Extract<
  BattleEvent,
  { type: "damage_resolved" }
>[] {
  return events.filter(
    (event): event is Extract<BattleEvent, { type: "damage_resolved" }> =>
      event.type === "damage_resolved",
  );
}

describe("BattleEngine core simulation", () => {
  it("uses 50ms fixed steps and scales all simulation time at 2x", () => {
    const engine = new BattleEngine(testSetup());
    engine.drainEvents();

    engine.advance(49);
    expect(engine.getSnapshot().elapsedMs).toBe(0);
    engine.advance(1);
    expect(engine.getSnapshot().elapsedMs).toBe(50);
    expect(engine.dispatch({ type: "pause" })).toEqual({ accepted: true });
    engine.advance(1_000);
    expect(engine.getSnapshot().elapsedMs).toBe(50);
    expect(engine.dispatch({ type: "resume" })).toEqual({ accepted: true });
    expect(engine.dispatch({ type: "set_speed", speed: 2 })).toEqual({
      accepted: true,
    });
    engine.advance(500);
    expect(engine.getSnapshot().elapsedMs).toBe(1_050);
  });

  it("is deterministic for the same seed and command stream", () => {
    const setup = testSetup({ seed: 9_001 });
    const left = new BattleEngine(setup);
    const right = new BattleEngine(setup);
    left.dispatch({ type: "use_order", order: "assault" });
    right.dispatch({ type: "use_order", order: "assault" });
    left.advance(2_000);
    right.advance(2_000);

    expect(left.getSnapshot()).toEqual(right.getSnapshot());
    expect(left.drainEvents()).toEqual(right.drainEvents());

    const otherSeed = new BattleEngine(testSetup({ seed: 9_002 }));
    otherSeed.advance(2_000);
    expect(otherSeed.getSnapshot().rngState).not.toBe(
      left.getSnapshot().rngState,
    );
  });

  it("publishes the exact HP delta as the damage event amount", () => {
    const engine = new BattleEngine(testSetup({ seed: 71 }));
    const before = engine.getSnapshot().squads["enemy-left"].hp;
    engine.drainEvents();
    engine.advance(50);
    const after = engine.getSnapshot().squads["enemy-left"].hp;
    const event = damageEvents(engine.drainEvents()).find(
      (candidate) => candidate.sourceId === "ally-left",
    );

    expect(event).toBeDefined();
    expect(event?.amount).toBe(before - after);
  });

  it("accumulates received damage energy in exact five-percent bands", () => {
    const ally = testSquad("ally-left", "ally", "left", {
      stats: { maxHp: 1_000, moveSpeed: 0 },
    });
    const enemy = testSquad("enemy-left", "enemy", "left", {
      stats: { attack: 30, attackIntervalMs: 50 },
    });
    const engine = new BattleEngine(testSetup({ allies: [ally], enemies: [enemy] }));
    engine.drainEvents();
    expect(
      engine.dispatch({
        type: "move_squad",
        squadId: ally.id,
        toLane: "center",
      }),
    ).toEqual({ accepted: true });
    engine.advance(500);

    const events = damageEvents(engine.drainEvents()).filter(
      (event) => event.targetId === ally.id,
    );
    const received = events.reduce((sum, event) => sum + event.amount, 0);
    const expectedEnergy =
      Math.floor((received / 1_000 + Number.EPSILON) / 0.05) * 4;
    expect(engine.getSnapshot().squads[ally.id].energy).toBe(expectedEnergy);
  });

  it("enforces adjacency, one manual move, 2500ms travel, and pending capacity", () => {
    const allies = [
      testSquad("ally-left", "ally", "left"),
      testSquad("ally-center", "ally", "center"),
      testSquad("ally-right", "ally", "right"),
    ];
    const enemies = [
      testSquad("enemy-left", "enemy", "left"),
      testSquad("enemy-center", "enemy", "center"),
      testSquad("enemy-right", "enemy", "right"),
    ];
    const engine = new BattleEngine(testSetup({ allies, enemies }));

    expect(
      engine.dispatch({
        type: "move_squad",
        squadId: "ally-left",
        toLane: "right",
      }),
    ).toEqual({ accepted: false, reason: "not_adjacent" });
    expect(
      engine.dispatch({
        type: "move_squad",
        squadId: "ally-left",
        toLane: "center",
      }),
    ).toEqual({ accepted: true });
    expect(
      engine.dispatch({
        type: "move_squad",
        squadId: "ally-right",
        toLane: "center",
      }),
    ).toEqual({ accepted: false, reason: "lane_full" });

    engine.advance(2_499);
    expect(engine.getSnapshot().squads["ally-left"]).toMatchObject({
      lane: "left",
      action: "relocating",
      movementRemainingMs: 50,
    });
    engine.advance(1);
    expect(engine.getSnapshot().squads["ally-left"]).toMatchObject({
      lane: "center",
      movementRemainingMs: 0,
      moveUsed: true,
    });
    expect(
      engine.dispatch({
        type: "move_squad",
        squadId: "ally-left",
        toLane: "left",
      }),
    ).toEqual({ accepted: false, reason: "move_used" });
  });

  it("makes emergency support immediate and deducts points only on success", () => {
    const allies = [
      testSquad("ally-left", "ally", "left"),
      testSquad("ally-center", "ally", "center"),
    ];
    const engine = new BattleEngine(testSetup({ allies }));

    expect(
      engine.dispatch({
        type: "use_order",
        order: "emergency_support",
        squadId: "ally-left",
        toLane: "right",
      }),
    ).toEqual({ accepted: false, reason: "not_adjacent" });
    expect(engine.getSnapshot().commandPoints).toBe(2);

    expect(
      engine.dispatch({
        type: "use_order",
        order: "emergency_support",
        squadId: "ally-left",
        toLane: "center",
      }),
    ).toEqual({ accepted: true });
    expect(engine.getSnapshot()).toMatchObject({ commandPoints: 1 });
    expect(engine.getSnapshot().squads["ally-left"]).toMatchObject({
      lane: "center",
      moveUsed: true,
      movementRemainingMs: 0,
    });
  });

  it("halts an in-progress lane relocation while its origin lane is held", () => {
    const engine = new BattleEngine(testSetup());

    expect(
      engine.dispatch({
        type: "move_squad",
        squadId: "ally-left",
        toLane: "center",
      }),
    ).toEqual({ accepted: true });
    expect(
      engine.dispatch({
        type: "use_order",
        order: "defend",
        targetLane: "left",
      }),
    ).toEqual({ accepted: true });

    engine.advance(1_000);
    expect(engine.getSnapshot().squads["ally-left"].relocation).toMatchObject({
      elapsedMs: 0,
      fromLane: "left",
      toLane: "center",
    });

    engine.advance(4_000);
    expect(
      engine.getSnapshot().squads["ally-left"].relocation?.elapsedMs,
    ).toBeGreaterThan(0);
  });

  it("starts deterministic adjacent auto-support after clearing a lane", () => {
    const ally = testSquad("ally-left", "ally", "left", {
      stats: { attack: 1_000, attackIntervalMs: 50 },
    });
    const enemies = [
      testSquad("enemy-left", "enemy", "left", { stats: { maxHp: 1 } }),
      testSquad("enemy-center", "enemy", "center", {
        stats: { maxHp: 50_000, attack: 1 },
      }),
    ];
    const engine = new BattleEngine(testSetup({ allies: [ally], enemies }));
    engine.drainEvents();
    engine.advance(100);

    expect(engine.getSnapshot().squads[ally.id].relocation).toMatchObject({
      kind: "auto",
      fromLane: "left",
      toLane: "center",
    });
  });

  it("handles victory, boss victory, timeout, abandon, and guarded debug wins", () => {
    const victory = new BattleEngine(
      testSetup({
        allies: [testSquad("ally", "ally", "left", { stats: { attack: 999 } })],
        enemies: [testSquad("enemy", "enemy", "left", { stats: { maxHp: 1 } })],
      }),
    );
    victory.advance(50);
    expect(victory.getSnapshot().status).toBe("victory");

    const boss = testSquad("boss", "enemy", "center", {
      isBoss: true,
      stats: { maxHp: 1 },
    });
    const bossBattle = new BattleEngine(
      testSetup({
        allies: [testSquad("ally", "ally", "center", { stats: { attack: 999 } })],
        enemies: [boss, testSquad("guard", "enemy", "left")],
        bossSquadId: boss.id,
      }),
    );
    bossBattle.advance(50);
    expect(bossBattle.getSnapshot().status).toBe("victory");
    expect(
      bossBattle
        .drainEvents()
        .find((event) => event.type === "battle_ended"),
    ).toMatchObject({ result: { reason: "boss_defeated" } });

    const timeout = new BattleEngine(
      testSetup({
        timeLimitMs: 100,
        allies: [
          testSquad("ally", "ally", "left", {
            stats: { range: 1, moveSpeed: 0 },
          }),
        ],
        enemies: [
          testSquad("enemy", "enemy", "left", {
            stats: { range: 1, moveSpeed: 0 },
          }),
        ],
      }),
    );
    timeout.advance(100);
    expect(timeout.getSnapshot()).toMatchObject({
      status: "defeat",
      elapsedMs: 100,
    });

    const abandoned = new BattleEngine(testSetup());
    expect(abandoned.dispatch({ type: "abandon" })).toEqual({ accepted: true });
    abandoned.advance(5_000);
    expect(abandoned.getSnapshot()).toMatchObject({
      status: "abandoned",
      elapsedMs: 0,
    });

    const normal = new BattleEngine(testSetup());
    expect(normal.dispatch({ type: "debug_win" })).toEqual({
      accepted: false,
      reason: "debug_disabled",
    });
    const debug = new BattleEngine(testSetup({ debug: true }));
    expect(debug.dispatch({ type: "debug_win" })).toEqual({ accepted: true });
    expect(debug.getSnapshot().status).toBe("victory");
  });
});
