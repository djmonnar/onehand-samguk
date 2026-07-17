import { ECONOMY, getChapterById, getStageById } from "@/data";
import { gameSaveSchema } from "@/schemas";
import type {
  BattleResultSummary,
  GameSave,
  Reward,
  RunState,
} from "@/types";
import { spend } from "./economy-service";
import { generateBoonChoices } from "./boon-service";
import {
  grantBossFirstClearHero,
  grantStageRewards,
} from "./reward-service";

const RUN_LANES = ["left", "center", "right"] as const;

export type BattleCompletion = Omit<BattleResultSummary, "rewards">;

export type ExpeditionTransitionRejection =
  | "active_run"
  | "formation_incomplete"
  | "insufficient_stamina"
  | "invalid_seed"
  | "unknown_chapter"
  | "no_active_run"
  | "already_resolved"
  | "unknown_stage"
  | "stage_mismatch"
  | "invalid_boon";

export interface RejectedExpeditionTransition {
  applied: false;
  save: GameSave;
  reason: ExpeditionTransitionRejection;
}

export interface StartedExpeditionTransition {
  applied: true;
  save: GameSave;
  stageId: string;
}

export interface ResolvedBattleTransition {
  applied: true;
  save: GameSave;
  rewards: Reward[];
  firstClear: boolean;
  destination: "boon" | "complete" | "failed";
  recruitedHeroId?: string;
}

export interface SelectedBoonTransition {
  applied: true;
  save: GameSave;
  boonId: string;
  nextStageId: string;
}

export interface AbandonedExpeditionTransition {
  applied: true;
  save: GameSave;
}

export type StartExpeditionTransition =
  | StartedExpeditionTransition
  | RejectedExpeditionTransition;
export type ResolveBattleTransition =
  | ResolvedBattleTransition
  | RejectedExpeditionTransition;
export type SelectBoonTransition =
  | SelectedBoonTransition
  | RejectedExpeditionTransition;
export type AbandonExpeditionTransition =
  | AbandonedExpeditionTransition
  | RejectedExpeditionTransition;

function rejected(
  save: GameSave,
  reason: ExpeditionTransitionRejection,
): RejectedExpeditionTransition {
  return { applied: false, save, reason };
}

function timestamp(now: Date): string {
  return now.toISOString();
}

function expectedStageId(run: Readonly<RunState>): string | undefined {
  const chapter = getChapterById(run.chapterId);
  return chapter?.stageIds[run.currentStageIndex - 1];
}

export function getExpeditionStageId(save: Readonly<GameSave>): string | undefined {
  return save.currentRun === undefined
    ? undefined
    : expectedStageId(save.currentRun);
}

export function startExpedition(
  save: GameSave,
  seed: number,
  now = new Date(),
  chapterId = "chapter-1",
): StartExpeditionTransition {
  if (save.currentRun?.status === "active") {
    return rejected(save, "active_run");
  }
  const chapter = getChapterById(chapterId);
  if (chapter === undefined || chapter.stageIds.length === 0) {
    return rejected(save, "unknown_chapter");
  }
  if (!Number.isSafeInteger(seed)) {
    return rejected(save, "invalid_seed");
  }

  const selectedHeroIds = RUN_LANES.map((lane) => save.formation[lane]);
  if (
    selectedHeroIds.some((heroId) => heroId === null) ||
    new Set(selectedHeroIds).size !== RUN_LANES.length
  ) {
    return rejected(save, "formation_incomplete");
  }

  const spentPlayer = spend(save.player, {
    currency: "stamina",
    amount: ECONOMY.expeditionStaminaCost,
  });
  if (spentPlayer === null) {
    return rejected(save, "insufficient_stamina");
  }
  const player =
    save.player.stamina >= save.player.maxStamina
      ? { ...spentPlayer, lastStaminaAt: timestamp(now) }
      : spentPlayer;

  const run: RunState = {
    chapterId,
    currentStageIndex: 1,
    selectedHeroIds: selectedHeroIds as string[],
    selectedBoonIds: [],
    pendingBoonIds: [],
    earnedRewards: [],
    rngSeed: seed,
    phase: "battle",
    status: "active",
  };
  const candidate: GameSave = {
    ...save,
    player,
    currentRun: run,
    lastSavedAt: timestamp(now),
  };
  delete candidate.lastBattleResult;
  const nextSave = gameSaveSchema.parse(candidate);

  return {
    applied: true,
    save: nextSave,
    stageId: chapter.stageIds[0],
  };
}

function failedRun(run: Readonly<RunState>): RunState {
  return {
    ...run,
    currentStageIndex: 1,
    selectedBoonIds: [],
    pendingBoonIds: [],
    phase: "battle",
    status: "lost",
  };
}

export function resolveExpeditionBattle(
  save: GameSave,
  completion: BattleCompletion,
  now = new Date(),
): ResolveBattleTransition {
  const run = save.currentRun;
  if (run === undefined) {
    return rejected(save, "no_active_run");
  }
  if (run.status !== "active" || run.phase !== "battle") {
    return rejected(save, "already_resolved");
  }
  if (getStageById(completion.stageId) === undefined) {
    return rejected(save, "unknown_stage");
  }
  const expected = expectedStageId(run);
  if (expected === undefined || completion.stageId !== expected) {
    return rejected(save, "stage_mismatch");
  }

  if (completion.outcome === "defeat") {
    const nextSave = gameSaveSchema.parse({
      ...save,
      currentRun: failedRun(run),
      lastBattleResult: {
        ...completion,
        rewards: [],
      },
      lastSavedAt: timestamp(now),
    });
    return {
      applied: true,
      save: nextSave,
      rewards: [],
      firstClear: false,
      destination: "failed",
    };
  }

  const rewardGrant = grantStageRewards(save, completion.stageId, now);
  const chapter = getChapterById(run.chapterId);
  if (chapter === undefined) {
    return rejected(save, "unknown_chapter");
  }
  const finalStage = run.currentStageIndex === chapter.stageIds.length;
  const earnedRewards = [
    ...run.earnedRewards,
    ...rewardGrant.rewards.map((reward) => ({ ...reward })),
  ];

  if (finalStage) {
    const recruitment = grantBossFirstClearHero(
      rewardGrant.save,
      completion.stageId,
      rewardGrant.firstClear,
      now,
    );
    const nextSave = gameSaveSchema.parse({
      ...recruitment.save,
      currentRun: {
        ...run,
        selectedBoonIds: [],
        pendingBoonIds: [],
        earnedRewards,
        phase: "battle",
        status: "won",
      },
      lastBattleResult: {
        ...completion,
        rewards: rewardGrant.rewards,
      },
      lastSavedAt: timestamp(now),
    });
    return {
      applied: true,
      save: nextSave,
      rewards: rewardGrant.rewards,
      firstClear: rewardGrant.firstClear,
      destination: "complete",
      ...(recruitment.heroId === undefined
        ? {}
        : { recruitedHeroId: recruitment.heroId }),
    };
  }

  const pendingBoonIds = generateBoonChoices(run);
  const nextSave = gameSaveSchema.parse({
    ...rewardGrant.save,
    currentRun: {
      ...run,
      pendingBoonIds,
      earnedRewards,
      phase: "boon",
      status: "active",
    },
    lastBattleResult: {
      ...completion,
      rewards: rewardGrant.rewards,
    },
    lastSavedAt: timestamp(now),
  });
  return {
    applied: true,
    save: nextSave,
    rewards: rewardGrant.rewards,
    firstClear: rewardGrant.firstClear,
    destination: "boon",
  };
}

export function selectExpeditionBoon(
  save: GameSave,
  boonId: string,
  now = new Date(),
): SelectBoonTransition {
  const run = save.currentRun;
  if (run === undefined) {
    return rejected(save, "no_active_run");
  }
  if (run.status !== "active" || run.phase !== "boon") {
    return rejected(save, "already_resolved");
  }
  if (!run.pendingBoonIds.includes(boonId)) {
    return rejected(save, "invalid_boon");
  }

  const chapter = getChapterById(run.chapterId);
  const nextStageId = chapter?.stageIds[run.currentStageIndex];
  if (chapter === undefined || nextStageId === undefined) {
    return rejected(save, "unknown_chapter");
  }

  const nextSave = gameSaveSchema.parse({
    ...save,
    currentRun: {
      ...run,
      currentStageIndex: run.currentStageIndex + 1,
      selectedBoonIds: [...run.selectedBoonIds, boonId],
      pendingBoonIds: [],
      phase: "battle",
    },
    lastSavedAt: timestamp(now),
  });
  return {
    applied: true,
    save: nextSave,
    boonId,
    nextStageId,
  };
}

export function abandonExpedition(
  save: GameSave,
  now = new Date(),
): AbandonExpeditionTransition {
  const run = save.currentRun;
  if (run === undefined) {
    return rejected(save, "no_active_run");
  }
  if (run.status !== "active") {
    return rejected(save, "already_resolved");
  }

  const candidate: GameSave = {
    ...save,
    currentRun: failedRun(run),
    lastSavedAt: timestamp(now),
  };
  delete candidate.lastBattleResult;
  const nextSave = gameSaveSchema.parse(candidate);
  return { applied: true, save: nextSave };
}
