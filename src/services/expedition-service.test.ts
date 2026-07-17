import { describe, expect, it } from "vitest";
import {
  BOONS,
  HERO_IDS,
  STAGES,
  createInitialSave,
  getStageById,
} from "@/data";
import { gameSaveSchema } from "@/schemas";
import type { GameSave, RunState } from "@/types";
import {
  abandonExpedition,
  resolveExpeditionBattle,
  selectExpeditionBoon,
  startExpedition,
  type BattleCompletion,
} from "./expedition-service";

const START = new Date("2026-07-17T00:00:00.000Z");
const RESOLVED_AT = new Date("2026-07-17T02:00:00.000Z");

function completion(
  stageId: string,
  outcome: BattleCompletion["outcome"] = "victory",
): BattleCompletion {
  return {
    outcome,
    stageId,
    elapsedMs: 32_150,
    defeatedEnemyIds: outcome === "victory"
      ? [`${stageId}-enemy-left`, `${stageId}-enemy-center`, `${stageId}-enemy-right`]
      : [`${stageId}-enemy-left`],
  };
}

function activeRun(
  currentStageIndex: number,
  overrides: Partial<RunState> = {},
): RunState {
  return {
    chapterId: "chapter-1",
    currentStageIndex,
    selectedHeroIds: [HERO_IDS.liuBei, HERO_IDS.guanYu, HERO_IDS.zhangFei],
    selectedBoonIds: [],
    pendingBoonIds: [],
    earnedRewards: [],
    rngSeed: 90_010,
    phase: "battle",
    status: "active",
    ...overrides,
  };
}

function saveAtStage(
  currentStageIndex: number,
  overrides: Partial<RunState> = {},
): GameSave {
  return gameSaveSchema.parse({
    ...createInitialSave(START),
    currentRun: activeRun(currentStageIndex, overrides),
  });
}

describe("expedition service", () => {
  it("starts from a formation snapshot and consumes stamina once", () => {
    const initial = createInitialSave(START);
    const started = startExpedition(initial, 40_404, RESOLVED_AT);
    expect(started.applied).toBe(true);
    if (!started.applied) {
      return;
    }

    expect(started.stageId).toBe("chapter-1-stage-1");
    expect(started.save.player.stamina).toBe(110);
    expect(started.save.currentRun).toMatchObject({
      currentStageIndex: 1,
      selectedHeroIds: [HERO_IDS.liuBei, HERO_IDS.guanYu, HERO_IDS.zhangFei],
      pendingBoonIds: [],
      phase: "battle",
      status: "active",
    });
    expect(started.save.lastSavedAt).toBe(RESOLVED_AT.toISOString());
    expect(initial.player.stamina).toBe(120);

    const duplicateStart = startExpedition(started.save, 40_405, RESOLVED_AT);
    expect(duplicateStart).toMatchObject({ applied: false, reason: "active_run" });
    expect(duplicateStart.save.player.stamina).toBe(110);
  });

  it("atomically grants a stage 1 victory and persists a deterministic boon checkpoint", () => {
    const before = saveAtStage(1);
    const stage = getStageById("chapter-1-stage-1");
    expect(stage).toBeDefined();
    if (stage === undefined) {
      return;
    }
    const firstGold = stage.firstClearRewards.find(
      (reward) => reward.kind === "currency" && reward.currency === "gold",
    );

    const resolved = resolveExpeditionBattle(
      before,
      completion(stage.id),
      RESOLVED_AT,
    );
    expect(resolved.applied).toBe(true);
    if (!resolved.applied) {
      return;
    }

    expect(resolved.destination).toBe("boon");
    expect(resolved.firstClear).toBe(true);
    expect(resolved.save.player.gold).toBe(
      before.player.gold + (firstGold?.amount ?? 0),
    );
    expect(resolved.save.clearedStageIds).toContain(stage.id);
    expect(resolved.save.currentRun).toMatchObject({
      currentStageIndex: 1,
      phase: "boon",
      status: "active",
    });
    expect(resolved.save.currentRun?.pendingBoonIds).toHaveLength(3);
    expect(new Set(resolved.save.currentRun?.pendingBoonIds)).toHaveLength(3);
    expect(resolved.save.currentRun?.earnedRewards).toEqual(resolved.rewards);
    expect(resolved.save.lastBattleResult?.rewards).toEqual(resolved.rewards);
    expect(resolved.save.lastSavedAt).toBe(RESOLVED_AT.toISOString());
    expect(() => gameSaveSchema.parse(resolved.save)).not.toThrow();
    expect(before.player.gold).toBe(20_000);

    const duplicate = resolveExpeditionBattle(
      resolved.save,
      completion(stage.id),
      RESOLVED_AT,
    );
    expect(duplicate).toMatchObject({
      applied: false,
      reason: "already_resolved",
    });
    expect(duplicate.save).toBe(resolved.save);
    expect(duplicate.save.player.gold).toBe(resolved.save.player.gold);
  });

  it("requires one of the persisted choices and advances exactly one stage", () => {
    const victory = resolveExpeditionBattle(
      saveAtStage(1),
      completion("chapter-1-stage-1"),
      RESOLVED_AT,
    );
    expect(victory.applied).toBe(true);
    if (!victory.applied) {
      return;
    }
    const pending = victory.save.currentRun?.pendingBoonIds ?? [];

    const invalid = selectExpeditionBoon(
      victory.save,
      "not-a-pending-boon",
      RESOLVED_AT,
    );
    expect(invalid).toMatchObject({ applied: false, reason: "invalid_boon" });

    const selected = selectExpeditionBoon(
      victory.save,
      pending[0],
      RESOLVED_AT,
    );
    expect(selected.applied).toBe(true);
    if (!selected.applied) {
      return;
    }
    expect(selected.nextStageId).toBe("chapter-1-stage-2");
    expect(selected.save.currentRun).toMatchObject({
      currentStageIndex: 2,
      selectedBoonIds: [pending[0]],
      pendingBoonIds: [],
      phase: "battle",
      status: "active",
    });

    const duplicate = selectExpeditionBoon(
      selected.save,
      pending[0],
      RESOLVED_AT,
    );
    expect(duplicate).toMatchObject({
      applied: false,
      reason: "already_resolved",
    });
  });

  it("ends a defeated expedition, clears temporary state, and preserves permanent rewards", () => {
    const save = saveAtStage(5, {
      selectedBoonIds: [BOONS[0].id, BOONS[1].id],
      earnedRewards: [
        { kind: "currency", currency: "gold", amount: 1_000 },
      ],
    });
    save.player.gold = 24_321;

    const defeated = resolveExpeditionBattle(
      save,
      completion("chapter-1-stage-5", "defeat"),
      RESOLVED_AT,
    );
    expect(defeated.applied).toBe(true);
    if (!defeated.applied) {
      return;
    }

    expect(defeated.destination).toBe("failed");
    expect(defeated.rewards).toEqual([]);
    expect(defeated.save.player.gold).toBe(24_321);
    expect(defeated.save.currentRun).toMatchObject({
      currentStageIndex: 1,
      selectedBoonIds: [],
      pendingBoonIds: [],
      phase: "battle",
      status: "lost",
    });
    expect(defeated.save.currentRun?.earnedRewards).toEqual(
      save.currentRun?.earnedRewards,
    );
    expect(defeated.save.lastBattleResult?.rewards).toEqual([]);
    expect(() => gameSaveSchema.parse(defeated.save)).not.toThrow();
  });

  it("recruits Zhang Jiao on the first boss clear and never grants him twice", () => {
    const before = gameSaveSchema.parse({
      ...saveAtStage(10, {
        selectedBoonIds: BOONS.slice(0, 8).map((boon) => boon.id),
      }),
      clearedStageIds: STAGES.slice(0, 9).map((stage) => stage.id),
    });
    const first = resolveExpeditionBattle(
      before,
      completion("chapter-1-stage-10"),
      RESOLVED_AT,
    );
    expect(first.applied).toBe(true);
    if (!first.applied) {
      return;
    }

    expect(first.destination).toBe("complete");
    expect(first.recruitedHeroId).toBe(HERO_IDS.zhangJiao);
    expect(first.save.heroes[HERO_IDS.zhangJiao]).toMatchObject({
      stars: 1,
      shards: 0,
    });
    expect(first.save.tavernPoolHeroIds).toContain(HERO_IDS.zhangJiao);
    expect(first.save.pendingHeroReveal).toEqual({
      heroId: HERO_IDS.zhangJiao,
      chapterId: "chapter-1",
    });
    expect(first.save.currentRun).toMatchObject({
      currentStageIndex: 10,
      selectedBoonIds: [],
      pendingBoonIds: [],
      phase: "battle",
      status: "won",
    });

    const duplicate = resolveExpeditionBattle(
      first.save,
      completion("chapter-1-stage-10"),
      RESOLVED_AT,
    );
    expect(duplicate).toMatchObject({
      applied: false,
      reason: "already_resolved",
    });
    expect(duplicate.save.heroes[HERO_IDS.zhangJiao].shards).toBe(0);

    const repeatBase: GameSave = {
      ...first.save,
      currentRun: activeRun(10),
    };
    delete repeatBase.pendingHeroReveal;
    const repeat = resolveExpeditionBattle(
      gameSaveSchema.parse(repeatBase),
      completion("chapter-1-stage-10"),
      RESOLVED_AT,
    );
    expect(repeat.applied).toBe(true);
    if (!repeat.applied) {
      return;
    }
    expect(repeat.firstClear).toBe(false);
    expect(repeat.recruitedHeroId).toBeUndefined();
    expect(repeat.save.heroes[HERO_IDS.zhangJiao].shards).toBe(0);
    expect(repeat.save.pendingHeroReveal).toBeUndefined();
    expect(repeat.rewards).toEqual(
      getStageById("chapter-1-stage-10")?.repeatRewards,
    );
  });

  it("abandons from a boon checkpoint without deleting earned permanent currency", () => {
    const save = saveAtStage(3, {
      selectedBoonIds: [BOONS[0].id],
      pendingBoonIds: BOONS.slice(1, 4).map((boon) => boon.id),
      phase: "boon",
      earnedRewards: [
        { kind: "currency", currency: "gold", amount: 900 },
      ],
    });
    save.player.gold = 22_222;

    const abandoned = abandonExpedition(save, RESOLVED_AT);
    expect(abandoned.applied).toBe(true);
    if (!abandoned.applied) {
      return;
    }
    expect(abandoned.save.player.gold).toBe(22_222);
    expect(abandoned.save.currentRun).toMatchObject({
      currentStageIndex: 1,
      selectedBoonIds: [],
      pendingBoonIds: [],
      phase: "battle",
      status: "lost",
    });
    expect(abandoned.save.currentRun?.earnedRewards).toEqual(
      save.currentRun?.earnedRewards,
    );
  });
});
