import type {
  BannerPityState,
  Formation,
  GameSave,
  OwnedEquipment,
  OwnedHero,
} from "@/types";
import { BANNERS } from "./banners";
import { createInitialPlayer } from "./economy";
import { EQUIPMENT, EQUIPMENT_IDS } from "./equipment";
import { HEROES, HERO_IDS } from "./heroes";

export const CURRENT_SAVE_VERSION = 3;
export const HIGH_LEVEL_DEBUG_SEED = 125_830_032;

export const INITIAL_FORMATION: Formation = {
  left: HERO_IDS.liuBei,
  center: HERO_IDS.guanYu,
  right: HERO_IDS.zhangFei,
};

const INITIAL_HERO_IDS = [
  HERO_IDS.liuBei,
  HERO_IDS.guanYu,
  HERO_IDS.zhangFei,
] as const;

const INITIAL_EQUIPMENT_IDS = [
  EQUIPMENT_IDS.ironSword,
  EQUIPMENT_IDS.woodenSpear,
  EQUIPMENT_IDS.shortBow,
  EQUIPMENT_IDS.leatherArmor,
  EQUIPMENT_IDS.lamellarVest,
  EQUIPMENT_IDS.clothRobe,
] as const;

function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function createOwnedHero(heroId: string, obtainedAt: string): OwnedHero {
  return {
    heroId,
    level: 1,
    exp: 0,
    stars: 1,
    shards: 0,
    activeSkillLevel: 1,
    passiveSkillLevels: {},
    equipped: {},
    obtainedAt,
  };
}

function createOwnedEquipment(
  equipmentId: string,
  index: number,
  obtainedAt: string,
): OwnedEquipment {
  return {
    uid: `initial-equipment-${index + 1}`,
    equipmentId,
    level: 1,
    stars: 1,
    locked: false,
    obtainedAt,
  };
}

function createBannerPity(): Record<string, BannerPityState> {
  return Object.fromEntries(
    BANNERS.map((banner) => [
      banner.id,
      {
        drawsSinceLegendary: 0,
        drawsSinceRare: 0,
        featuredGuaranteed: false,
        totalDraws: 0,
      },
    ]),
  );
}

export function createInitialSave(now = new Date()): GameSave {
  const timestamp = now.toISOString();
  const heroes = Object.fromEntries(
    INITIAL_HERO_IDS.map((heroId) => [heroId, createOwnedHero(heroId, timestamp)]),
  );

  return {
    saveVersion: CURRENT_SAVE_VERSION,
    player: createInitialPlayer(now),
    heroes,
    equipment: INITIAL_EQUIPMENT_IDS.map((equipmentId, index) =>
      createOwnedEquipment(equipmentId, index, timestamp),
    ),
    items: { "hero-exp-book": 0 },
    formation: { ...INITIAL_FORMATION },
    unlockedHeroIds: [...INITIAL_HERO_IDS],
    tavernPoolHeroIds: [...INITIAL_HERO_IDS, HERO_IDS.zhaoYun],
    clearedStageIds: [],
    unlockedChapterIds: ["chapter-1"],
    bannerPity: createBannerPity(),
    tavernState: {
      baseSeed: 0x5a17c0de,
      history: [],
    },
    shopState: {
      localDate: localDateKey(now),
      purchases: {},
      purchasePeriods: {},
      refreshCount: 0,
      freeRefreshUsed: false,
      rotationSeed: 1_841,
      offerIds: [],
    },
    settings: {
      soundEnabled: true,
      musicEnabled: true,
      vibrationEnabled: true,
      autoSkill: false,
      skipRecruitAnimation: false,
      reducedMotion: false,
    },
    lastSavedAt: timestamp,
  };
}

export function createHighLevelDebugSave(
  seed = HIGH_LEVEL_DEBUG_SEED,
  now = new Date(),
): GameSave {
  const save = createInitialSave(now);
  const timestamp = now.toISOString();
  const heroes = Object.fromEntries(
    HEROES.map((hero) => [
      hero.id,
      {
        ...createOwnedHero(hero.id, timestamp),
        level: 32,
        exp: 1_250,
        stars: hero.rarity === "legendary" ? 4 : 3,
        activeSkillLevel: 4,
        passiveSkillLevels: Object.fromEntries(
          hero.passiveSkillIds.map((passiveId) => [passiveId, 3]),
        ),
      } satisfies OwnedHero,
    ]),
  );

  const equipment = EQUIPMENT.map((item, index) => ({
    uid: `debug-equipment-${index + 1}`,
    equipmentId: item.id,
    level: item.rarity === "legendary" ? 35 : 20,
    stars: item.rarity === "legendary" ? 3 : 2,
    locked: item.rarity === "legendary",
    obtainedAt: timestamp,
  } satisfies OwnedEquipment));

  return {
    ...save,
    player: {
      ...save.player,
      nickname: "주공1234",
      level: 32,
      exp: 8_420,
      gold: 125_830,
      jade: 8_880,
      stamina: 120,
      recruitmentTickets: 30,
      souls: 2_400,
      refineStones: 1_200,
    },
    heroes,
    equipment,
    items: { "hero-exp-book": 320 },
    unlockedHeroIds: HEROES.map((hero) => hero.id),
    tavernPoolHeroIds: HEROES.map((hero) => hero.id),
    clearedStageIds: [
      "chapter-1-stage-1",
      "chapter-1-stage-2",
      "chapter-1-stage-3",
      "chapter-1-stage-4",
      "chapter-1-stage-5",
      "chapter-1-stage-6",
      "chapter-1-stage-7",
      "chapter-1-stage-8",
      "chapter-1-stage-9",
    ],
    bannerPity: Object.fromEntries(
      BANNERS.map((banner) => [
        banner.id,
        {
          drawsSinceLegendary: 29,
          drawsSinceRare: 9,
          featuredGuaranteed: false,
          totalDraws: 29,
        } satisfies BannerPityState,
      ]),
    ),
    debugRngSeed: seed,
    lastSavedAt: timestamp,
  };
}
