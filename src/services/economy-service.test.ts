import { describe, expect, it } from "vitest";
import { EQUIPMENT_IDS, HERO_IDS, createInitialSave } from "@/data";
import {
  applyRewards,
  canSpend,
  grant,
  recoverStamina,
  spend,
} from "./economy-service";

const FIXED_NOW = new Date("2026-07-16T03:00:00.000Z");

describe("economy service", () => {
  it("checks and spends currency without mutating the player", () => {
    const player = createInitialSave(FIXED_NOW).player;

    expect(canSpend(player, { currency: "stamina", amount: 10 })).toBe(true);
    expect(canSpend(player, { currency: "jade", amount: 2_001 })).toBe(false);
    expect(spend(player, { currency: "stamina", amount: 10 })).toMatchObject({
      stamina: 110,
    });
    expect(spend(player, { currency: "jade", amount: 2_001 })).toBeNull();
    expect(player.stamina).toBe(120);
  });

  it("grants currency and clamps stamina at its maximum", () => {
    const player = {
      ...createInitialSave(FIXED_NOW).player,
      stamina: 115,
    };

    expect(grant(player, { currency: "stamina", amount: 30 }).stamina).toBe(120);
    expect(grant(player, { currency: "gold", amount: 500 }).gold).toBe(20_500);
    expect(grant(player, { currency: "playerExp", amount: 25 }).exp).toBe(25);
  });

  it("recovers offline stamina by whole five-minute intervals", () => {
    const player = {
      ...createInitialSave(FIXED_NOW).player,
      stamina: 100,
      lastStaminaAt: FIXED_NOW.toISOString(),
    };
    const result = recoverStamina(
      player,
      new Date(FIXED_NOW.getTime() + 17 * 60_000),
    );

    expect(result).toMatchObject({ recovered: 3, changed: true });
    expect(result.player.stamina).toBe(103);
    expect(result.player.lastStaminaAt).toBe("2026-07-16T03:15:00.000Z");
    expect(player.stamina).toBe(100);
  });

  it("does not bank elapsed regeneration after reaching maximum stamina", () => {
    const player = {
      ...createInitialSave(FIXED_NOW).player,
      stamina: 119,
      lastStaminaAt: FIXED_NOW.toISOString(),
    };
    const now = new Date(FIXED_NOW.getTime() + 60 * 60_000);
    const result = recoverStamina(player, now);

    expect(result.recovered).toBe(1);
    expect(result.player.stamina).toBe(120);
    expect(result.player.lastStaminaAt).toBe(now.toISOString());
  });

  it("applies currency, item, hero, and equipment rewards deterministically", () => {
    const save = createInitialSave(FIXED_NOW);
    const rewards = [
      { kind: "currency", currency: "gold", amount: 700 },
      { kind: "item", itemId: "hero-exp-book", amount: 3 },
      { kind: "hero", heroId: HERO_IDS.zhaoYun, amount: 2 },
      { kind: "equipment", equipmentId: EQUIPMENT_IDS.heartMirror, amount: 2 },
    ] as const;

    const first = applyRewards(save, rewards);
    const replay = applyRewards(save, rewards);

    expect(first).toEqual(replay);
    expect(first.player.gold).toBe(20_700);
    expect(first.items["hero-exp-book"]).toBe(3);
    expect(first.heroes[HERO_IDS.zhaoYun]).toMatchObject({ stars: 1, shards: 80 });
    expect(first.unlockedHeroIds).toContain(HERO_IDS.zhaoYun);
    expect(first.equipment.slice(-2).map((item) => item.uid)).toEqual([
      `reward-${EQUIPMENT_IDS.heartMirror}-1`,
      `reward-${EQUIPMENT_IDS.heartMirror}-2`,
    ]);
    expect(save.player.gold).toBe(20_000);
    expect(save.heroes[HERO_IDS.zhaoYun]).toBeUndefined();
  });

  it("rejects malformed amounts and unknown reward definitions", () => {
    const save = createInitialSave(FIXED_NOW);

    expect(() => canSpend(save.player, { currency: "gold", amount: -1 })).toThrow(
      RangeError,
    );
    expect(() =>
      applyRewards(save, [{ kind: "hero", heroId: "missing-hero", amount: 1 }]),
    ).toThrow("Unknown hero reward");
  });
});
