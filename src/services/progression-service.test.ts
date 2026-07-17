import { describe, expect, it } from "vitest";
import { HERO_IDS, createInitialSave } from "@/data";
import {
  levelUpHero,
  previewActiveSkillUpgrade,
  previewHeroLevelUp,
  promoteHero,
  upgradeActiveSkill,
} from "./progression-service";

const FIXED_NOW = new Date("2026-07-16T03:00:00.000Z");

describe("progression service", () => {
  it("previews and applies book, experience, and gold level costs immutably", () => {
    const save = createInitialSave(FIXED_NOW);
    save.items["hero-exp-book"] = 2;
    const before = structuredClone(save);

    const preview = previewHeroLevelUp(save, HERO_IDS.liuBei, 2);
    expect(preview).toMatchObject({
      ok: true,
      preview: {
        levelBefore: 1,
        levelAfter: 2,
        levelCap: 20,
        expBooksCost: 2,
        goldCost: 300,
        expAfter: 75,
        canAfford: true,
      },
    });

    const result = levelUpHero(save, HERO_IDS.liuBei, 2);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.save.heroes[HERO_IDS.liuBei]).toMatchObject({
      level: 2,
      exp: 75,
    });
    expect(result.save.items["hero-exp-book"]).toBe(0);
    expect(result.save.player.gold).toBe(19_700);
    expect(save).toEqual(before);
  });

  it("uses existing hero experience before consuming books across levels", () => {
    const save = createInitialSave(FIXED_NOW);
    save.heroes[HERO_IDS.liuBei].exp = 100;
    save.items["hero-exp-book"] = 2;

    const result = levelUpHero(save, HERO_IDS.liuBei, 3);
    expect(result).toMatchObject({
      ok: true,
      preview: {
        expBooksCost: 2,
        goldCost: 700,
        expAfter: 25,
      },
      save: {
        player: { gold: 19_300 },
        items: { "hero-exp-book": 0 },
      },
    });
  });

  it("enforces the star level cap and rejects invalid targets", () => {
    const save = createInitialSave(FIXED_NOW);
    save.heroes[HERO_IDS.liuBei].level = 20;

    expect(previewHeroLevelUp(save, HERO_IDS.liuBei, 21)).toMatchObject({
      ok: false,
      reason: "star-level-cap",
    });
    expect(previewHeroLevelUp(save, HERO_IDS.liuBei, 20)).toMatchObject({
      ok: false,
      reason: "invalid-target-level",
    });
  });

  it("reports shortages and leaves the input save untouched", () => {
    const save = createInitialSave(FIXED_NOW);
    const before = structuredClone(save);

    const result = levelUpHero(save, HERO_IDS.liuBei, 2);
    expect(result).toMatchObject({
      ok: false,
      reason: "insufficient-exp-books",
      preview: { missingExpBooks: 2 },
    });
    expect(save).toEqual(before);
  });

  it("reports an exact gold shortage after books are available", () => {
    const save = createInitialSave(FIXED_NOW);
    save.items["hero-exp-book"] = 2;
    save.player.gold = 299;

    expect(levelUpHero(save, HERO_IDS.liuBei, 2)).toMatchObject({
      ok: false,
      reason: "insufficient-gold",
      preview: { goldCost: 300, missingGold: 1 },
    });
    expect(save.items["hero-exp-book"]).toBe(2);
    expect(save.player.gold).toBe(299);
  });

  it("promotes with the configured shard cost and raises the level cap", () => {
    const save = createInitialSave(FIXED_NOW);
    save.heroes[HERO_IDS.liuBei].shards = 20;
    const before = structuredClone(save);

    const result = promoteHero(save, HERO_IDS.liuBei);
    expect(result).toMatchObject({
      ok: true,
      preview: {
        starsBefore: 1,
        starsAfter: 2,
        levelCapBefore: 20,
        levelCapAfter: 30,
        shardsCost: 20,
      },
      save: {
        heroes: {
          [HERO_IDS.liuBei]: { stars: 2, shards: 0 },
        },
      },
    });
    expect(save).toEqual(before);
  });

  it("blocks promotion without shards and at five stars", () => {
    const save = createInitialSave(FIXED_NOW);
    expect(promoteHero(save, HERO_IDS.liuBei)).toMatchObject({
      ok: false,
      reason: "insufficient-shards",
    });

    save.heroes[HERO_IDS.liuBei].stars = 5;
    expect(promoteHero(save, HERO_IDS.liuBei)).toMatchObject({
      ok: false,
      reason: "max-stars",
    });
  });

  it("upgrades the active skill with gold and souls and exposes its multiplier", () => {
    const save = createInitialSave(FIXED_NOW);
    save.player.souls = 20;
    const preview = previewActiveSkillUpgrade(save, HERO_IDS.guanYu);
    expect(preview).toMatchObject({
      ok: true,
      preview: {
        levelBefore: 1,
        levelAfter: 2,
        goldCost: 1_000,
        soulsCost: 20,
        powerMultiplierBefore: 1,
        powerMultiplierAfter: 1.1,
        canAfford: true,
      },
    });

    const result = upgradeActiveSkill(save, HERO_IDS.guanYu);
    expect(result).toMatchObject({
      ok: true,
      save: {
        player: { gold: 19_000, souls: 0 },
        heroes: {
          [HERO_IDS.guanYu]: { activeSkillLevel: 2 },
        },
      },
    });
    expect(save.heroes[HERO_IDS.guanYu].activeSkillLevel).toBe(1);
    expect(save.player.souls).toBe(20);
  });

  it("blocks skill upgrades without souls and at the maximum level", () => {
    const save = createInitialSave(FIXED_NOW);
    expect(upgradeActiveSkill(save, HERO_IDS.zhangFei)).toMatchObject({
      ok: false,
      reason: "insufficient-souls",
    });

    save.heroes[HERO_IDS.zhangFei].activeSkillLevel = 5;
    expect(upgradeActiveSkill(save, HERO_IDS.zhangFei)).toMatchObject({
      ok: false,
      reason: "max-active-skill-level",
    });
  });

  it("does not spend souls when active skill gold is insufficient", () => {
    const save = createInitialSave(FIXED_NOW);
    save.player.gold = 999;
    save.player.souls = 20;

    expect(upgradeActiveSkill(save, HERO_IDS.zhangFei)).toMatchObject({
      ok: false,
      reason: "insufficient-gold",
      preview: { missingGold: 1 },
    });
    expect(save.player).toMatchObject({ gold: 999, souls: 20 });
  });

  it("rejects growth for heroes that are not owned", () => {
    const save = createInitialSave(FIXED_NOW);
    expect(levelUpHero(save, HERO_IDS.zhangJiao, 2)).toMatchObject({
      ok: false,
      reason: "hero-not-owned",
    });
  });
});
