import { getChapterById, getStageById } from "@/data";
import { gameSaveSchema } from "@/schemas";
import type { GameSave, Reward } from "@/types";
import { applyRewards } from "./economy-service";

export interface StageRewardGrant {
  save: GameSave;
  rewards: Reward[];
  firstClear: boolean;
  heroExperience: number;
}

export interface BossRecruitmentGrant {
  save: GameSave;
  newlyRecruited: boolean;
  heroId?: string;
}

function timestamp(now: Date): string {
  return now.toISOString();
}

function cloneRewards(rewards: readonly Reward[]): Reward[] {
  return rewards.map((reward) => ({ ...reward }));
}

function stageHeroExperience(stageIndex: number, firstClear: boolean): number {
  return firstClear
    ? 45 + stageIndex * 8
    : 25 + stageIndex * 5;
}

function grantExpeditionHeroExperience(
  save: Readonly<GameSave>,
  amount: number,
): GameSave {
  const runHeroIds = save.currentRun?.selectedHeroIds;
  const formationHeroIds = Object.values(save.formation).filter(
    (heroId): heroId is string => heroId !== null,
  );
  const heroIds = new Set(runHeroIds ?? formationHeroIds);
  const heroes = { ...save.heroes };

  for (const heroId of heroIds) {
    const owned = heroes[heroId];
    if (owned === undefined) {
      continue;
    }
    const exp = owned.exp + amount;
    if (!Number.isSafeInteger(exp)) {
      throw new RangeError("Hero experience exceeds the safe integer range");
    }
    heroes[heroId] = { ...owned, exp };
  }

  return { ...save, heroes };
}

/** Grants the configured first/repeat stage rewards and records the clear. */
export function grantStageRewards(
  save: GameSave,
  stageId: string,
  now = new Date(),
): StageRewardGrant {
  const stage = getStageById(stageId);
  if (stage === undefined) {
    throw new RangeError(`Unknown stage reward source: ${stageId}`);
  }

  const firstClear = !save.clearedStageIds.includes(stage.id);
  const rewards = cloneRewards(
    firstClear ? stage.firstClearRewards : stage.repeatRewards,
  );
  const stampedSave: GameSave = {
    ...save,
    lastSavedAt: timestamp(now),
  };
  const heroExperience = stageHeroExperience(stage.index, firstClear);
  const rewarded = grantExpeditionHeroExperience(
    applyRewards(stampedSave, rewards),
    heroExperience,
  );
  const nextSave = gameSaveSchema.parse({
    ...rewarded,
    clearedStageIds: firstClear
      ? [...rewarded.clearedStageIds, stage.id]
      : [...rewarded.clearedStageIds],
    lastSavedAt: timestamp(now),
  });

  return { save: nextSave, rewards, firstClear, heroExperience };
}

/**
 * Grants a chapter boss's first-clear hero exactly once. An already-owned hero
 * is never converted into duplicate shards by this path.
 */
export function grantBossFirstClearHero(
  save: GameSave,
  stageId: string,
  firstClear: boolean,
  now = new Date(),
): BossRecruitmentGrant {
  const stage = getStageById(stageId);
  if (stage === undefined) {
    throw new RangeError(`Unknown boss reward source: ${stageId}`);
  }
  if (!firstClear || stage.type !== "boss") {
    return { save, newlyRecruited: false };
  }

  const chapter = getChapterById(stage.chapterId);
  if (chapter === undefined) {
    throw new RangeError(`Unknown boss chapter: ${stage.chapterId}`);
  }

  const heroId = chapter.firstClearHeroId;
  const newlyRecruited = save.heroes[heroId] === undefined;
  const stampedSave: GameSave = {
    ...save,
    lastSavedAt: timestamp(now),
  };
  const withHero = newlyRecruited
    ? applyRewards(stampedSave, [
        { kind: "hero", heroId, amount: 1 },
      ])
    : stampedSave;
  const tavernPoolHeroIds = withHero.tavernPoolHeroIds.includes(heroId)
    ? [...withHero.tavernPoolHeroIds]
    : [...withHero.tavernPoolHeroIds, heroId];
  const nextSave = gameSaveSchema.parse({
    ...withHero,
    tavernPoolHeroIds,
    ...(newlyRecruited
      ? { pendingHeroReveal: { heroId, chapterId: chapter.id } }
      : {}),
    lastSavedAt: timestamp(now),
  });

  return {
    save: nextSave,
    newlyRecruited,
    ...(newlyRecruited ? { heroId } : {}),
  };
}
