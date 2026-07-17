import { describe, expect, it } from "vitest";
import {
  EQUIPMENT_RECRUITMENT_RATES,
  HERO_RECRUITMENT_RATES,
  HERO_IDS,
  createHighLevelDebugSave,
  createInitialSave,
  getBannerById,
  getHeroById,
} from "@/data";
import { SeededRng } from "@/game/rng";
import { gameSaveSchema } from "@/schemas";
import type { GameSave, Rarity, RarityRates } from "@/types";
import {
  executeRecruitment,
  getDuplicateHeroShardAmount,
  getRecruitmentPaymentOptions,
  getRecruitmentPoolIds,
  sampleRarityFromRates,
  sampleRecruitmentKind,
} from "./recruitment-service";

const FIXED_NOW = new Date("2026-07-17T03:00:00.000Z");
const HERO_BANNER_ID = "hero-recruitment";
const EQUIPMENT_BANNER_ID = "equipment-recruitment";
const MIXED_BANNER_ID = "mixed-recruitment";

function forceNextLegendary(save: GameSave, bannerId = HERO_BANNER_ID): GameSave {
  return {
    ...save,
    bannerPity: {
      ...save.bannerPity,
      [bannerId]: {
        ...save.bannerPity[bannerId],
        drawsSinceLegendary: 29,
      },
    },
  };
}

describe("recruitment data pools", () => {
  it("provides every non-zero rarity and keeps story heroes locked", () => {
    const save = createInitialSave(FIXED_NOW);

    expect(getHeroById(HERO_IDS.zhaoYun)?.rarity).toBe("legendary");
    expect(getRecruitmentPoolIds(save, "hero", "advanced").length).toBeGreaterThan(0);
    expect(getRecruitmentPoolIds(save, "hero", "rare").length).toBeGreaterThan(0);
    expect(getRecruitmentPoolIds(save, "equipment", "advanced").length).toBeGreaterThan(0);
    expect(getRecruitmentPoolIds(save, "hero", "legendary")).not.toContain(
      HERO_IDS.zhangJiao,
    );

    const unlocked = {
      ...save,
      tavernPoolHeroIds: [...save.tavernPoolHeroIds, HERO_IDS.zhangJiao],
    };
    expect(getRecruitmentPoolIds(unlocked, "hero", "legendary")).toContain(
      HERO_IDS.zhangJiao,
    );
  });
});

describe("recruitment payments and deterministic transactions", () => {
  it("quotes and spends exact ticket or discounted jade costs", () => {
    const save = createInitialSave(FIXED_NOW);
    const single = getRecruitmentPaymentOptions(save, HERO_BANNER_ID, 1);
    const ten = getRecruitmentPaymentOptions(save, HERO_BANNER_ID, 10);

    expect(single).toEqual(expect.arrayContaining([
      expect.objectContaining({ payment: "tickets", cost: 1, available: true }),
      expect.objectContaining({ payment: "jade", cost: 200, available: true }),
    ]));
    expect(ten).toEqual(expect.arrayContaining([
      expect.objectContaining({ payment: "tickets", cost: 10, available: false }),
      expect.objectContaining({ payment: "jade", cost: 1_800, available: true }),
    ]));

    const ticketDraw = executeRecruitment(save, {
      bannerId: HERO_BANNER_ID,
      count: 1,
      payment: "tickets",
    }, { now: FIXED_NOW, seed: 101 });
    expect(ticketDraw.ok).toBe(true);
    if (!ticketDraw.ok) return;
    expect(ticketDraw.nextSave.player.recruitmentTickets).toBe(2);
    expect(ticketDraw.nextSave.player.jade).toBe(2_000);

    const jadeDraw = executeRecruitment(save, {
      bannerId: HERO_BANNER_ID,
      count: 10,
      payment: "jade",
    }, { now: FIXED_NOW, seed: 101 });
    expect(jadeDraw.ok).toBe(true);
    if (!jadeDraw.ok) return;
    expect(jadeDraw.nextSave.player.jade).toBe(200);
    expect(jadeDraw.nextSave.player.recruitmentTickets).toBe(3);
  });

  it("replays the same ten results, UIDs, pity, and history for one input", () => {
    const save = createInitialSave(FIXED_NOW);
    const request = {
      bannerId: MIXED_BANNER_ID,
      count: 10,
      payment: "jade",
    } as const;
    const first = executeRecruitment(save, request, { now: FIXED_NOW, seed: 777 });
    const replay = executeRecruitment(save, request, { now: FIXED_NOW, seed: 777 });

    expect(first).toEqual(replay);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.results).toHaveLength(10);
    expect(first.nextSave.tavernState.history).toEqual(first.results);
    expect(first.pity.totalDraws).toBe(10);
    expect(new Set(first.results.map((result) => result.id)).size).toBe(10);
    expect(() => gameSaveSchema.parse(first.nextSave)).not.toThrow();
  });

  it("leaves payment, pity, and inventory untouched when capacity blocks a draw", () => {
    const save = createInitialSave(FIXED_NOW);
    const equipment = Array.from({ length: 200 }, (_, index) => ({
      ...save.equipment[0],
      uid: `capacity-${index}`,
    }));
    const full = { ...save, equipment };
    const result = executeRecruitment(full, {
      bannerId: EQUIPMENT_BANNER_ID,
      count: 1,
      payment: "tickets",
    }, { now: FIXED_NOW, seed: 12 });

    expect(result).toMatchObject({
      ok: false,
      reason: "inventory-full",
      required: 1,
      available: 0,
    });
    expect(full.player.recruitmentTickets).toBe(3);
    expect(full.bannerPity[EQUIPMENT_BANNER_ID].totalDraws).toBe(0);
    expect(full.equipment).toHaveLength(200);
  });
});

describe("recruitment guarantees and duplicates", () => {
  it("uses the configured shard conversion for every hero rarity", () => {
    expect({
      advanced: getDuplicateHeroShardAmount("advanced"),
      rare: getDuplicateHeroShardAmount("rare"),
      epic: getDuplicateHeroShardAmount("epic"),
      legendary: getDuplicateHeroShardAmount("legendary"),
    }).toEqual({ advanced: 10, rare: 20, epic: 40, legendary: 80 });
  });

  it("forces rare-or-higher on draw ten and legendary on draw thirty", () => {
    const rareSave = createInitialSave(FIXED_NOW);
    rareSave.bannerPity[HERO_BANNER_ID].drawsSinceRare = 9;
    const rare = executeRecruitment(rareSave, {
      bannerId: HERO_BANNER_ID,
      count: 1,
      payment: "tickets",
    }, { now: FIXED_NOW, seed: 5 });
    expect(rare.ok).toBe(true);
    if (!rare.ok) return;
    expect(["rare", "epic", "legendary"]).toContain(rare.results[0].rarity);
    expect(rare.results[0].guarantee).toBe("rare");
    expect(rare.pity.drawsSinceRare).toBe(0);

    const legendarySave = forceNextLegendary(createInitialSave(FIXED_NOW));
    const legendary = executeRecruitment(legendarySave, {
      bannerId: HERO_BANNER_ID,
      count: 1,
      payment: "tickets",
    }, { now: FIXED_NOW, seed: 6 });
    expect(legendary.ok).toBe(true);
    if (!legendary.ok) return;
    expect(legendary.results[0].rarity).toBe("legendary");
    expect(legendary.results[0].guarantee).toBe("legendary");
    expect(legendary.pity.drawsSinceLegendary).toBe(0);
  });

  it("marks a missed featured legendary and guarantees the next legendary", () => {
    let missed: Extract<ReturnType<typeof executeRecruitment>, { ok: true }> | undefined;
    for (let seed = 1; seed <= 100 && missed === undefined; seed += 1) {
      const result = executeRecruitment(
        forceNextLegendary(createInitialSave(FIXED_NOW)),
        { bannerId: HERO_BANNER_ID, count: 1, payment: "tickets" },
        { now: FIXED_NOW, seed },
      );
      if (result.ok && !result.results[0].isFeatured) {
        missed = result;
      }
    }

    expect(missed).toBeDefined();
    if (missed === undefined) return;
    expect(missed.pity.featuredGuaranteed).toBe(true);

    const nextLegendary = forceNextLegendary(missed.nextSave);
    const guaranteed = executeRecruitment(nextLegendary, {
      bannerId: HERO_BANNER_ID,
      count: 1,
      payment: "tickets",
    }, { now: FIXED_NOW, seed: 999 });
    expect(guaranteed.ok).toBe(true);
    if (!guaranteed.ok) return;
    expect(guaranteed.results[0]).toMatchObject({
      definitionId: HERO_IDS.zhaoYun,
      rarity: "legendary",
      isFeatured: true,
      guarantee: "featured",
    });
    expect(guaranteed.pity.featuredGuaranteed).toBe(false);
  });

  it("converts a duplicate featured legendary hero into 80 shards", () => {
    const save = forceNextLegendary(createHighLevelDebugSave(44, FIXED_NOW));
    save.bannerPity[HERO_BANNER_ID].featuredGuaranteed = true;
    const before = save.heroes[HERO_IDS.zhaoYun].shards;
    const result = executeRecruitment(save, {
      bannerId: HERO_BANNER_ID,
      count: 1,
      payment: "tickets",
    }, { now: FIXED_NOW, seed: 44 });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.results[0]).toMatchObject({
      definitionId: HERO_IDS.zhaoYun,
      isNew: false,
      convertedShards: 80,
    });
    expect(result.nextSave.heroes[HERO_IDS.zhaoYun].shards).toBe(before + 80);
  });
});

describe("raw recruitment probabilities", () => {
  it("tracks configured hero/equipment rates over 10,000 seeded samples", () => {
    const sample = (rates: RarityRates, seed: number) => {
      const rng = new SeededRng(seed);
      const counts: Record<Rarity, number> = {
        common: 0,
        advanced: 0,
        rare: 0,
        epic: 0,
        legendary: 0,
      };
      for (let index = 0; index < 10_000; index += 1) {
        counts[sampleRarityFromRates(rates, rng)] += 1;
      }
      return counts;
    };
    const hero = sample(HERO_RECRUITMENT_RATES, 8_001);
    const equipment = sample(EQUIPMENT_RECRUITMENT_RATES, 8_002);

    expect(hero.advanced / 10_000).toBeCloseTo(0.5, 1);
    expect(hero.rare / 10_000).toBeCloseTo(0.35, 1);
    expect(hero.epic / 10_000).toBeCloseTo(0.12, 1);
    expect(hero.legendary / 10_000).toBeCloseTo(0.03, 1);
    expect(equipment.advanced / 10_000).toBeCloseTo(0.5, 1);
    expect(equipment.rare / 10_000).toBeCloseTo(0.32, 1);
    expect(equipment.epic / 10_000).toBeCloseTo(0.14, 1);
    expect(equipment.legendary / 10_000).toBeCloseTo(0.04, 1);
  });

  it("uses a 40/60 result split before applying mixed type rates", () => {
    const banner = getBannerById(MIXED_BANNER_ID);
    expect(banner).toBeDefined();
    if (banner === undefined) return;
    const rng = new SeededRng(91_919);
    let heroes = 0;
    for (let index = 0; index < 10_000; index += 1) {
      if (sampleRecruitmentKind(banner, rng) === "hero") {
        heroes += 1;
      }
    }
    expect(heroes / 10_000).toBeCloseTo(0.4, 1);
    expect(banner.heroRarityRates).toEqual(HERO_RECRUITMENT_RATES);
    expect(banner.equipmentRarityRates).toEqual(EQUIPMENT_RECRUITMENT_RATES);
  });
});
