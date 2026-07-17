import {
  HERO_EXP_BOOK_ITEM_ID,
  HERO_EXP_BOOK_VALUE,
  MAX_ACTIVE_SKILL_LEVEL,
  MAX_HERO_STARS,
  getActiveSkillPowerMultiplier,
  getActiveSkillUpgradeCost,
  getHeroExperienceForNextLevel,
  getHeroLevelCap,
  getHeroLevelGoldCost,
  getHeroPromotionShardCost,
} from "@/data/progression";
import { getHeroById } from "@/data/heroes";
import type { GameSave, OwnedHero } from "@/types";

export type ProgressionFailureReason =
  | "hero-not-owned"
  | "hero-definition-missing"
  | "invalid-hero-state"
  | "invalid-target-level"
  | "star-level-cap"
  | "max-stars"
  | "max-active-skill-level"
  | "insufficient-exp-books"
  | "insufficient-gold"
  | "insufficient-shards"
  | "insufficient-souls";

export interface ProgressionFailure<TPreview = never> {
  ok: false;
  reason: ProgressionFailureReason;
  heroId: string;
  preview?: TPreview;
}

export interface HeroLevelUpPreview {
  heroId: string;
  levelBefore: number;
  levelAfter: number;
  levelCap: number;
  expBefore: number;
  expAfter: number;
  expBooksCost: number;
  goldCost: number;
  availableExpBooks: number;
  availableGold: number;
  missingExpBooks: number;
  missingGold: number;
  canAfford: boolean;
}

export interface HeroPromotionPreview {
  heroId: string;
  starsBefore: number;
  starsAfter: number;
  levelCapBefore: number;
  levelCapAfter: number;
  shardsCost: number;
  availableShards: number;
  missingShards: number;
  canAfford: boolean;
}

export interface ActiveSkillUpgradePreview {
  heroId: string;
  levelBefore: number;
  levelAfter: number;
  goldCost: number;
  soulsCost: number;
  availableGold: number;
  availableSouls: number;
  missingGold: number;
  missingSouls: number;
  powerMultiplierBefore: number;
  powerMultiplierAfter: number;
  canAfford: boolean;
}

export type ProgressionPreviewResult<TPreview> =
  | { ok: true; preview: TPreview }
  | ProgressionFailure<TPreview>;

export type ProgressionMutationResult<TPreview> =
  | { ok: true; save: GameSave; preview: TPreview }
  | ProgressionFailure<TPreview>;

function heroFailure<TPreview>(
  heroId: string,
  reason: ProgressionFailureReason,
  preview?: TPreview,
): ProgressionFailure<TPreview> {
  return preview === undefined
    ? { ok: false, reason, heroId }
    : { ok: false, reason, heroId, preview };
}

function findOwnedHero(
  save: Readonly<GameSave>,
  heroId: string,
): OwnedHero | ProgressionFailure {
  const owned = save.heroes[heroId];
  if (owned === undefined) {
    return heroFailure(heroId, "hero-not-owned");
  }
  if (getHeroById(heroId) === undefined) {
    return heroFailure(heroId, "hero-definition-missing");
  }
  if (
    !Number.isSafeInteger(owned.level) ||
    owned.level < 1 ||
    !Number.isSafeInteger(owned.exp) ||
    owned.exp < 0 ||
    !Number.isSafeInteger(owned.stars) ||
    owned.stars < 1 ||
    owned.stars > MAX_HERO_STARS ||
    !Number.isSafeInteger(owned.activeSkillLevel) ||
    owned.activeSkillLevel < 1 ||
    owned.activeSkillLevel > MAX_ACTIVE_SKILL_LEVEL
  ) {
    return heroFailure(heroId, "invalid-hero-state");
  }
  return owned;
}

function isProgressionFailure(
  value: OwnedHero | ProgressionFailure,
): value is ProgressionFailure {
  return "ok" in value && value.ok === false;
}

export function previewHeroLevelUp(
  save: Readonly<GameSave>,
  heroId: string,
  targetLevel: number,
): ProgressionPreviewResult<HeroLevelUpPreview> {
  const owned = findOwnedHero(save, heroId);
  if (isProgressionFailure(owned)) {
    return owned;
  }

  const levelCap = getHeroLevelCap(owned.stars);
  if (levelCap === 0 || owned.level > levelCap) {
    return heroFailure(heroId, "invalid-hero-state");
  }
  if (!Number.isSafeInteger(targetLevel) || targetLevel <= owned.level) {
    return heroFailure(heroId, "invalid-target-level");
  }
  if (owned.level >= levelCap || targetLevel > levelCap) {
    return heroFailure(heroId, "star-level-cap");
  }

  let expAfter = owned.exp;
  let expBooksCost = 0;
  let goldCost = 0;
  for (let level = owned.level; level < targetLevel; level += 1) {
    const requiredExp = getHeroExperienceForNextLevel(level);
    const stepGold = getHeroLevelGoldCost(level);
    if (requiredExp <= 0 || stepGold <= 0) {
      return heroFailure(heroId, "invalid-target-level");
    }

    if (expAfter < requiredExp) {
      const books = Math.ceil((requiredExp - expAfter) / HERO_EXP_BOOK_VALUE);
      expBooksCost += books;
      expAfter += books * HERO_EXP_BOOK_VALUE;
    }
    expAfter -= requiredExp;
    goldCost += stepGold;
  }

  const availableExpBooks = save.items[HERO_EXP_BOOK_ITEM_ID] ?? 0;
  const availableGold = save.player.gold;
  const missingExpBooks = Math.max(0, expBooksCost - availableExpBooks);
  const missingGold = Math.max(0, goldCost - availableGold);
  const preview: HeroLevelUpPreview = {
    heroId,
    levelBefore: owned.level,
    levelAfter: targetLevel,
    levelCap,
    expBefore: owned.exp,
    expAfter,
    expBooksCost,
    goldCost,
    availableExpBooks,
    availableGold,
    missingExpBooks,
    missingGold,
    canAfford: missingExpBooks === 0 && missingGold === 0,
  };
  return { ok: true, preview };
}

export function levelUpHero(
  save: Readonly<GameSave>,
  heroId: string,
  targetLevel: number,
): ProgressionMutationResult<HeroLevelUpPreview> {
  const result = previewHeroLevelUp(save, heroId, targetLevel);
  if (!result.ok) {
    return result;
  }
  const { preview } = result;
  if (preview.missingExpBooks > 0) {
    return heroFailure(heroId, "insufficient-exp-books", preview);
  }
  if (preview.missingGold > 0) {
    return heroFailure(heroId, "insufficient-gold", preview);
  }

  const owned = save.heroes[heroId];
  const saveAfter: GameSave = {
    ...save,
    player: {
      ...save.player,
      gold: save.player.gold - preview.goldCost,
    },
    items: {
      ...save.items,
      [HERO_EXP_BOOK_ITEM_ID]:
        preview.availableExpBooks - preview.expBooksCost,
    },
    heroes: {
      ...save.heroes,
      [heroId]: {
        ...owned,
        level: preview.levelAfter,
        exp: preview.expAfter,
      },
    },
  };
  return { ok: true, save: saveAfter, preview };
}

export function previewHeroPromotion(
  save: Readonly<GameSave>,
  heroId: string,
): ProgressionPreviewResult<HeroPromotionPreview> {
  const owned = findOwnedHero(save, heroId);
  if (isProgressionFailure(owned)) {
    return owned;
  }
  if (owned.stars >= MAX_HERO_STARS) {
    return heroFailure(heroId, "max-stars");
  }

  const shardsCost = getHeroPromotionShardCost(owned.stars);
  if (shardsCost <= 0) {
    return heroFailure(heroId, "invalid-hero-state");
  }
  const missingShards = Math.max(0, shardsCost - owned.shards);
  const preview: HeroPromotionPreview = {
    heroId,
    starsBefore: owned.stars,
    starsAfter: owned.stars + 1,
    levelCapBefore: getHeroLevelCap(owned.stars),
    levelCapAfter: getHeroLevelCap(owned.stars + 1),
    shardsCost,
    availableShards: owned.shards,
    missingShards,
    canAfford: missingShards === 0,
  };
  return { ok: true, preview };
}

export function promoteHero(
  save: Readonly<GameSave>,
  heroId: string,
): ProgressionMutationResult<HeroPromotionPreview> {
  const result = previewHeroPromotion(save, heroId);
  if (!result.ok) {
    return result;
  }
  const { preview } = result;
  if (preview.missingShards > 0) {
    return heroFailure(heroId, "insufficient-shards", preview);
  }

  const owned = save.heroes[heroId];
  return {
    ok: true,
    preview,
    save: {
      ...save,
      heroes: {
        ...save.heroes,
        [heroId]: {
          ...owned,
          stars: preview.starsAfter,
          shards: owned.shards - preview.shardsCost,
        },
      },
    },
  };
}

export function previewActiveSkillUpgrade(
  save: Readonly<GameSave>,
  heroId: string,
): ProgressionPreviewResult<ActiveSkillUpgradePreview> {
  const owned = findOwnedHero(save, heroId);
  if (isProgressionFailure(owned)) {
    return owned;
  }
  if (owned.activeSkillLevel >= MAX_ACTIVE_SKILL_LEVEL) {
    return heroFailure(heroId, "max-active-skill-level");
  }

  const cost = getActiveSkillUpgradeCost(owned.activeSkillLevel);
  if (cost === undefined) {
    return heroFailure(heroId, "invalid-hero-state");
  }
  const missingGold = Math.max(0, cost.gold - save.player.gold);
  const missingSouls = Math.max(0, cost.souls - save.player.souls);
  const preview: ActiveSkillUpgradePreview = {
    heroId,
    levelBefore: owned.activeSkillLevel,
    levelAfter: owned.activeSkillLevel + 1,
    goldCost: cost.gold,
    soulsCost: cost.souls,
    availableGold: save.player.gold,
    availableSouls: save.player.souls,
    missingGold,
    missingSouls,
    powerMultiplierBefore: getActiveSkillPowerMultiplier(owned.activeSkillLevel),
    powerMultiplierAfter: getActiveSkillPowerMultiplier(
      owned.activeSkillLevel + 1,
    ),
    canAfford: missingGold === 0 && missingSouls === 0,
  };
  return { ok: true, preview };
}

export function upgradeActiveSkill(
  save: Readonly<GameSave>,
  heroId: string,
): ProgressionMutationResult<ActiveSkillUpgradePreview> {
  const result = previewActiveSkillUpgrade(save, heroId);
  if (!result.ok) {
    return result;
  }
  const { preview } = result;
  if (preview.missingSouls > 0) {
    return heroFailure(heroId, "insufficient-souls", preview);
  }
  if (preview.missingGold > 0) {
    return heroFailure(heroId, "insufficient-gold", preview);
  }

  const owned = save.heroes[heroId];
  return {
    ok: true,
    preview,
    save: {
      ...save,
      player: {
        ...save.player,
        gold: save.player.gold - preview.goldCost,
        souls: save.player.souls - preview.soulsCost,
      },
      heroes: {
        ...save.heroes,
        [heroId]: {
          ...owned,
          activeSkillLevel: preview.levelAfter,
        },
      },
    },
  };
}
