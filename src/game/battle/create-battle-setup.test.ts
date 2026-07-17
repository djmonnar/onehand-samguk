import { describe, expect, it } from "vitest";
import {
  HERO_IDS,
  createHighLevelDebugSave,
  createInitialSave,
  getStageById,
} from "@/data";
import type { Formation } from "@/types";
import { deriveSeed } from "@/game/rng";
import { createBattleSetup } from "./create-battle-setup";

const FORMATION: Formation = {
  left: HERO_IDS.liuBei,
  center: HERO_IDS.guanYu,
  right: HERO_IDS.zhangFei,
};

describe("createBattleSetup", () => {
  it("preserves formation lanes and stage enemy definitions", () => {
    const save = createInitialSave(new Date("2026-07-16T00:00:00.000Z"));
    const stage = getStageById("chapter-1-stage-1");
    expect(stage).toBeDefined();

    const setup = createBattleSetup({ save, formation: FORMATION, stage: stage! });

    expect(setup.allies.map(({ heroId, lane }) => ({ heroId, lane }))).toEqual([
      { heroId: HERO_IDS.liuBei, lane: "left" },
      { heroId: HERO_IDS.guanYu, lane: "center" },
      { heroId: HERO_IDS.zhangFei, lane: "right" },
    ]);
    expect(setup.enemies).toHaveLength(3);
    expect(setup.timeLimitMs).toBe(60_000);
  });

  it("adds only equipment referenced by the owned hero's equipped slots", () => {
    const save = createInitialSave(new Date("2026-07-16T00:00:00.000Z"));
    const stage = getStageById("chapter-1-stage-1")!;
    save.heroes[HERO_IDS.liuBei].equipped = {
      weaponUid: "initial-equipment-1",
      armorUid: "initial-equipment-4",
    };

    const setup = createBattleSetup({ save, formation: FORMATION, stage });
    const liuBei = setup.allies.find((squad) => squad.heroId === HERO_IDS.liuBei);

    expect(liuBei?.stats).toMatchObject({
      maxHp: 1_350,
      attack: 126,
      defense: 86,
    });
  });

  it("uses explicit, run, debug, and fallback seeds in priority order", () => {
    const save = createInitialSave(new Date("2026-07-16T00:00:00.000Z"));
    const stage = getStageById("chapter-1-stage-1")!;
    save.debugRngSeed = 20;
    save.currentRun = {
      chapterId: "chapter-1",
      currentStageIndex: 1,
      selectedHeroIds: Object.values(FORMATION) as string[],
      selectedBoonIds: [],
      pendingBoonIds: [],
      earnedRewards: [],
      rngSeed: 30,
      phase: "battle",
      status: "active",
    };

    expect(createBattleSetup({ save, formation: FORMATION, stage }).seed).toBe(
      deriveSeed(30, "battle-1"),
    );
    expect(
      createBattleSetup({ save, formation: FORMATION, stage, seed: 40 }).seed,
    ).toBe(40);
  });

  it("identifies the stage-10 boss and rejects incomplete formations", () => {
    const save = createInitialSave(new Date("2026-07-16T00:00:00.000Z"));
    const bossStage = getStageById("chapter-1-stage-10")!;
    const setup = createBattleSetup({
      save,
      formation: FORMATION,
      stage: bossStage,
      debug: true,
    });

    expect(setup.bossSquadId).toContain("enemy-center");
    expect(setup.debug).toBe(true);
    expect(() =>
      createBattleSetup({
        save,
        formation: { ...FORMATION, right: null },
        stage: bossStage,
      }),
    ).toThrow(/three unique heroes/);
  });

  it("compiles troop and critical boons into ally battle stats", () => {
    const save = createHighLevelDebugSave(777, new Date("2026-07-16T00:00:00.000Z"));
    save.currentRun = {
      chapterId: "chapter-1",
      currentStageIndex: 2,
      selectedHeroIds: [HERO_IDS.zhangJiao, HERO_IDS.liuBei, HERO_IDS.guanYu],
      selectedBoonIds: [
        "archer-attack-up",
        "infantry-max-hp-up",
        "critical-rate-up",
        "critical-damage-up",
      ],
      pendingBoonIds: [],
      earnedRewards: [],
      rngSeed: 777,
      phase: "battle",
      status: "active",
    };
    const stage = getStageById("chapter-1-stage-2")!;
    const formation = {
      left: HERO_IDS.zhangJiao,
      center: HERO_IDS.liuBei,
      right: HERO_IDS.guanYu,
    } as const;
    const baseline = createHighLevelDebugSave(777, new Date("2026-07-16T00:00:00.000Z"));
    const baseSetup = createBattleSetup({ save: baseline, formation, stage });
    const boonSetup = createBattleSetup({ save, formation, stage });

    const baseArcher = baseSetup.allies.find((ally) => ally.heroId === HERO_IDS.zhangJiao)!;
    const boonArcher = boonSetup.allies.find((ally) => ally.heroId === HERO_IDS.zhangJiao)!;
    const baseInfantry = baseSetup.allies.find((ally) => ally.heroId === HERO_IDS.liuBei)!;
    const boonInfantry = boonSetup.allies.find((ally) => ally.heroId === HERO_IDS.liuBei)!;
    expect(boonArcher.stats.attack).toBeCloseTo(baseArcher.stats.attack * 1.2);
    expect(boonInfantry.stats.maxHp).toBeCloseTo(baseInfantry.stats.maxHp * 1.25);
    expect(boonArcher.stats.critRate).toBeCloseTo(baseArcher.stats.critRate + 0.1);
    expect(boonArcher.stats.critDamage).toBeCloseTo(baseArcher.stats.critDamage + 0.3);
  });
});
