import { describe, expect, it } from "vitest";
import {
  HERO_IDS,
  createInitialSave,
  getStageById,
} from "@/data";
import { gameSaveSchema } from "@/schemas";
import {
  grantBossFirstClearHero,
  grantStageRewards,
} from "./reward-service";

const START = new Date("2026-07-17T00:00:00.000Z");
const REWARDED_AT = new Date("2026-07-17T01:23:45.000Z");

describe("reward service", () => {
  it("grants first-clear rewards immediately and repeat rewards thereafter", () => {
    const initial = createInitialSave(START);
    const stage = getStageById("chapter-1-stage-1");
    expect(stage).toBeDefined();
    if (stage === undefined) {
      return;
    }

    const first = grantStageRewards(initial, stage.id, REWARDED_AT);
    const firstGold = stage.firstClearRewards.find(
      (reward) => reward.kind === "currency" && reward.currency === "gold",
    );
    expect(first.firstClear).toBe(true);
    expect(first.save.player.gold).toBe(
      initial.player.gold + (firstGold?.amount ?? 0),
    );
    expect(first.save.player.souls).toBeGreaterThan(initial.player.souls);
    expect(first.save.player.refineStones).toBeGreaterThan(
      initial.player.refineStones,
    );
    expect(first.save.items["hero-exp-book"]).toBeGreaterThan(
      initial.items["hero-exp-book"],
    );
    for (const heroId of Object.values(initial.formation)) {
      expect(first.save.heroes[heroId!].exp).toBe(first.heroExperience);
    }
    expect(first.save.clearedStageIds).toEqual([stage.id]);
    expect(first.save.lastSavedAt).toBe(REWARDED_AT.toISOString());
    expect(() => gameSaveSchema.parse(first.save)).not.toThrow();

    const repeat = grantStageRewards(first.save, stage.id, REWARDED_AT);
    const repeatGold = stage.repeatRewards.find(
      (reward) => reward.kind === "currency" && reward.currency === "gold",
    );
    expect(repeat.firstClear).toBe(false);
    expect(repeat.save.player.gold).toBe(
      first.save.player.gold + (repeatGold?.amount ?? 0),
    );
    for (const heroId of Object.values(initial.formation)) {
      expect(repeat.save.heroes[heroId!].exp).toBe(
        first.heroExperience + repeat.heroExperience,
      );
    }
    expect(repeat.save.clearedStageIds).toEqual([stage.id]);
  });

  it("grants battle experience to the run snapshot instead of a later formation edit", () => {
    const initial = createInitialSave(START);
    initial.currentRun = {
      chapterId: "chapter-1",
      currentStageIndex: 1,
      selectedHeroIds: [HERO_IDS.liuBei, HERO_IDS.guanYu, HERO_IDS.zhangFei],
      selectedBoonIds: [],
      pendingBoonIds: [],
      earnedRewards: [],
      rngSeed: 7,
      phase: "battle",
      status: "active",
    };
    initial.formation.right = null;

    const result = grantStageRewards(initial, "chapter-1-stage-1", REWARDED_AT);

    expect(result.heroExperience).toBeGreaterThan(0);
    expect(result.save.heroes[HERO_IDS.zhangFei].exp).toBe(result.heroExperience);
  });

  it("recruits the first-clear boss hero without ever converting a replay to shards", () => {
    const initial = createInitialSave(START);
    const first = grantBossFirstClearHero(
      initial,
      "chapter-1-stage-10",
      true,
      REWARDED_AT,
    );

    expect(first.newlyRecruited).toBe(true);
    expect(first.heroId).toBe(HERO_IDS.zhangJiao);
    expect(first.save.heroes[HERO_IDS.zhangJiao]).toMatchObject({
      stars: 1,
      shards: 0,
    });
    expect(first.save.tavernPoolHeroIds).toContain(HERO_IDS.zhangJiao);
    expect(first.save.pendingHeroReveal).toEqual({
      heroId: HERO_IDS.zhangJiao,
      chapterId: "chapter-1",
    });
    expect(first.save.heroes[HERO_IDS.zhangJiao].obtainedAt).toBe(
      REWARDED_AT.toISOString(),
    );

    const replayedFirstClear = grantBossFirstClearHero(
      first.save,
      "chapter-1-stage-10",
      true,
      REWARDED_AT,
    );
    expect(replayedFirstClear.newlyRecruited).toBe(false);
    expect(replayedFirstClear.save.heroes[HERO_IDS.zhangJiao].shards).toBe(0);
    expect(
      replayedFirstClear.save.tavernPoolHeroIds.filter(
        (heroId) => heroId === HERO_IDS.zhangJiao,
      ),
    ).toHaveLength(1);
  });

  it("does nothing for a repeat boss clear", () => {
    const initial = createInitialSave(START);
    const result = grantBossFirstClearHero(
      initial,
      "chapter-1-stage-10",
      false,
      REWARDED_AT,
    );

    expect(result).toEqual({ save: initial, newlyRecruited: false });
    expect(result.save.heroes[HERO_IDS.zhangJiao]).toBeUndefined();
  });
});
