import { describe, expect, it } from "vitest";
import {
  BANNERS,
  BOONS,
  CHAPTERS,
  EQUIPMENT,
  EQUIPMENT_BY_ID,
  HEROES,
  HERO_BY_ID,
  HERO_IDS,
  SHOP_PRODUCTS,
  STAGES,
  createHighLevelDebugSave,
  createInitialSave,
  getEquipmentById,
  getHeroById,
  getStageById,
} from "@/data";
import { gameSaveSchema } from "@/schemas";

const FIXED_NOW = new Date("2026-07-16T03:00:00.000Z");

describe("MVP content data", () => {
  it("contains every required content slice", () => {
    expect(HEROES.length).toBeGreaterThanOrEqual(6);
    expect(HEROES.some((hero) => hero.rarity === "advanced")).toBe(true);
    expect(HEROES.some((hero) => hero.rarity === "rare")).toBe(true);
    expect(EQUIPMENT.length).toBeGreaterThanOrEqual(12);
    expect(EQUIPMENT.filter((item) => "exclusiveHeroId" in item)).toHaveLength(3);
    expect(BOONS).toHaveLength(12);
    expect(CHAPTERS).toHaveLength(1);
    expect(STAGES).toHaveLength(10);
    expect(BANNERS).toHaveLength(3);
    expect(SHOP_PRODUCTS.length).toBeGreaterThanOrEqual(8);

    expect(STAGES.slice(0, 7).every((stage) => stage.type === "normal")).toBe(true);
    expect(STAGES[7].type).toBe("elite");
    expect(STAGES[8].type).toBe("elite");
    expect(STAGES[9]).toMatchObject({
      type: "boss",
      bossHeroId: HERO_IDS.zhangJiao,
    });
    expect(CHAPTERS[0].firstClearHeroId).toBe(HERO_IDS.zhangJiao);
    expect(
      STAGES[9].firstClearRewards.some((reward) => reward.kind === "hero"),
    ).toBe(false);

    const archerSquads = STAGES.flatMap((stage) => stage.enemySquads).filter(
      (squad) => squad.troopType === "archer",
    );
    expect(archerSquads.length).toBeGreaterThan(0);
    expect(archerSquads.every((squad) => squad.stats.range >= 170)).toBe(true);
    expect(
      STAGES[9].enemySquads.find((squad) => squad.isBoss)?.stats.range,
    ).toBe(180);
  });

  it("exports stable ID maps and lookup helpers", () => {
    expect(HERO_BY_ID[HERO_IDS.guanYu]).toBe(getHeroById(HERO_IDS.guanYu));
    expect(getEquipmentById("green-dragon-crescent-blade")).toBe(
      EQUIPMENT_BY_ID["green-dragon-crescent-blade"],
    );
    expect(getStageById("chapter-1-stage-10")?.name).toBe("천공장군 장각");
  });
});

describe("initial save data", () => {
  it("matches the exact new-player resources and roster", () => {
    const save = gameSaveSchema.parse(createInitialSave(FIXED_NOW));

    expect(save.player).toMatchObject({
      level: 1,
      exp: 0,
      gold: 20_000,
      jade: 2_000,
      stamina: 120,
      maxStamina: 120,
      recruitmentTickets: 3,
      souls: 0,
      refineStones: 30,
    });
    expect(Object.keys(save.heroes).sort()).toEqual(
      [HERO_IDS.liuBei, HERO_IDS.guanYu, HERO_IDS.zhangFei].sort(),
    );
    expect(Object.values(save.heroes).every((hero) => hero.level === 1 && hero.stars === 1)).toBe(true);
    expect(save.formation).toEqual({
      left: HERO_IDS.liuBei,
      center: HERO_IDS.guanYu,
      right: HERO_IDS.zhangFei,
    });

    const ownedDefinitions = save.equipment.map((item) => EQUIPMENT_BY_ID[item.equipmentId]);
    expect(ownedDefinitions.filter((item) => item.slot === "weapon")).toHaveLength(3);
    expect(ownedDefinitions.filter((item) => item.slot === "armor")).toHaveLength(3);
    expect(ownedDefinitions.every((item) => item.rarity === "common")).toBe(true);
    expect(save.unlockedChapterIds).toEqual(["chapter-1"]);
  });

  it("provides a deterministic high-level debug seed and full roster", () => {
    const debug = gameSaveSchema.parse(createHighLevelDebugSave(777, FIXED_NOW));

    expect(debug.debugRngSeed).toBe(777);
    expect(debug.player.level).toBe(32);
    expect(Object.keys(debug.heroes)).toHaveLength(HEROES.length);
    expect(debug.equipment).toHaveLength(EQUIPMENT.length);
    expect(debug.bannerPity["hero-recruitment"].drawsSinceLegendary).toBe(29);
  });
});
