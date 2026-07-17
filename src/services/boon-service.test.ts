import { describe, expect, it } from "vitest";
import { BOONS, HERO_IDS, getBoonById } from "@/data";
import type { RunState } from "@/types";
import {
  boonWeightForHeroes,
  generateBoonChoices,
} from "./boon-service";

function testRun(overrides: Partial<RunState> = {}): RunState {
  return {
    chapterId: "chapter-1",
    currentStageIndex: 1,
    selectedHeroIds: [HERO_IDS.liuBei, HERO_IDS.guanYu, HERO_IDS.zhangFei],
    selectedBoonIds: [],
    pendingBoonIds: [],
    earnedRewards: [],
    rngSeed: 71_701,
    phase: "battle",
    status: "active",
    ...overrides,
  };
}

describe("boon service", () => {
  it("generates three deterministic choices without replacement", () => {
    const run = testRun();
    const first = generateBoonChoices(run);
    const replay = generateBoonChoices(run);

    expect(first).toEqual(replay);
    expect(first).toHaveLength(3);
    expect(new Set(first)).toHaveLength(3);
    expect(first.every((boonId) => getBoonById(boonId) !== undefined)).toBe(true);
    expect(run.pendingBoonIds).toEqual([]);
  });

  it("excludes every boon already selected during the expedition", () => {
    const selectedBoonIds: string[] = BOONS.slice(0, 5).map((boon) => boon.id);
    const choices = generateBoonChoices(testRun({ selectedBoonIds }));

    expect(choices.some((boonId) => selectedBoonIds.includes(boonId))).toBe(false);
  });

  it("raises relevant troop boon weights and lowers irrelevant ones", () => {
    const cavalry = getBoonById("cavalry-first-charge-up");
    const archer = getBoonById("archer-attack-up");
    const general = getBoonById("all-skill-damage-up");
    expect(cavalry).toBeDefined();
    expect(archer).toBeDefined();
    expect(general).toBeDefined();
    if (cavalry === undefined || archer === undefined || general === undefined) {
      return;
    }

    const heroes = [HERO_IDS.liuBei, HERO_IDS.guanYu, HERO_IDS.zhangFei];
    expect(boonWeightForHeroes(cavalry, heroes)).toBe(cavalry.weight * 2.5);
    expect(boonWeightForHeroes(archer, heroes)).toBe(archer.weight * 0.25);
    expect(boonWeightForHeroes(general, heroes)).toBe(general.weight);
  });

  it("rejects an impossible choice count instead of returning an invalid checkpoint", () => {
    const selectedBoonIds = BOONS.slice(0, 10).map((boon) => boon.id);
    expect(() => generateBoonChoices(testRun({ selectedBoonIds }))).toThrow(
      "Not enough unselected boons",
    );
  });
});
