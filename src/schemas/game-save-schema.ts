import { z } from "zod";
import { getEquipmentById } from "@/data/equipment";
import { getBoonById } from "@/data/boons";
import { getChapterById } from "@/data/chapters";
import { getHeroById } from "@/data/heroes";
import { getHeroLevelCap } from "@/data/progression";
import { getStageById } from "@/data/stages";
import type { GameSave } from "@/types";

const idSchema = z.string().min(1);
const isoDateSchema = z.string().datetime({ offset: true });
const nonNegativeInt = z.number().int().nonnegative();
const positiveInt = z.number().int().positive();

const EQUIPMENT_SLOT_FIELDS = [
  { field: "weaponUid", slot: "weapon" },
  { field: "armorUid", slot: "armor" },
  { field: "treasureUid", slot: "treasure" },
] as const;

export const currencyIdSchema = z.enum([
  "gold",
  "jade",
  "stamina",
  "recruitmentTickets",
  "souls",
  "refineStones",
  "playerExp",
]);

export const rewardSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("currency"),
    currency: currencyIdSchema,
    amount: positiveInt,
  }),
  z.object({
    kind: z.literal("item"),
    itemId: idSchema,
    amount: positiveInt,
  }),
  z.object({
    kind: z.literal("hero"),
    heroId: idSchema,
    amount: positiveInt,
  }),
  z.object({
    kind: z.literal("equipment"),
    equipmentId: idSchema,
    amount: positiveInt,
  }),
]);

export const ownedHeroSchema = z.object({
  heroId: idSchema,
  level: positiveInt,
  exp: nonNegativeInt,
  stars: z.number().int().min(1).max(5),
  shards: nonNegativeInt,
  activeSkillLevel: z.number().int().min(1).max(5),
  passiveSkillLevels: z.record(idSchema, z.number().int().min(1).max(5)),
  equipped: z.object({
    weaponUid: idSchema.optional(),
    armorUid: idSchema.optional(),
    treasureUid: idSchema.optional(),
  }),
  obtainedAt: isoDateSchema,
});

export const ownedEquipmentSchema = z.object({
  uid: idSchema,
  equipmentId: idSchema,
  level: positiveInt,
  stars: z.number().int().min(1).max(5),
  locked: z.boolean(),
  equippedToHeroId: idSchema.optional(),
  obtainedAt: isoDateSchema,
});

export const playerStateSchema = z.object({
  nickname: z.string().min(1).max(20),
  level: positiveInt,
  exp: nonNegativeInt,
  gold: nonNegativeInt,
  jade: nonNegativeInt,
  stamina: nonNegativeInt,
  maxStamina: positiveInt,
  recruitmentTickets: nonNegativeInt,
  souls: nonNegativeInt,
  refineStones: nonNegativeInt,
  lastStaminaAt: isoDateSchema,
}).refine((player) => player.stamina <= player.maxStamina, {
  message: "stamina must not exceed maxStamina",
  path: ["stamina"],
});

export const formationSchema = z.object({
  left: idSchema.nullable(),
  center: idSchema.nullable(),
  right: idSchema.nullable(),
}).superRefine((formation, context) => {
  const heroIds = Object.values(formation).filter((value): value is string => value !== null);
  if (new Set(heroIds).size !== heroIds.length) {
    context.addIssue({
      code: "custom",
      message: "A hero can only occupy one lane",
    });
  }
});

export const runStateSchema = z.object({
  chapterId: idSchema,
  currentStageIndex: z.number().int().min(1).max(10),
  selectedHeroIds: z.array(idSchema).length(3).refine((ids) => new Set(ids).size === ids.length, {
    message: "Run heroes must be unique",
  }),
  selectedBoonIds: z.array(idSchema),
  pendingBoonIds: z.array(idSchema),
  earnedRewards: z.array(rewardSchema),
  rngSeed: z.number().int(),
  phase: z.enum(["battle", "boon"]),
  status: z.enum(["active", "won", "lost"]),
}).superRefine((run, context) => {
  if (getChapterById(run.chapterId) === undefined) {
    context.addIssue({
      code: "custom",
      path: ["chapterId"],
      message: "Run chapter must exist",
    });
  }

  for (const [field, boonIds] of [
    ["selectedBoonIds", run.selectedBoonIds],
    ["pendingBoonIds", run.pendingBoonIds],
  ] as const) {
    if (new Set(boonIds).size !== boonIds.length) {
      context.addIssue({
        code: "custom",
        path: [field],
        message: "Run boon IDs must be unique",
      });
    }
    boonIds.forEach((boonId, index) => {
      if (getBoonById(boonId) === undefined) {
        context.addIssue({
          code: "custom",
          path: [field, index],
          message: "Run boon must exist",
        });
      }
    });
  }

  if (run.pendingBoonIds.some((boonId) => run.selectedBoonIds.includes(boonId))) {
    context.addIssue({
      code: "custom",
      path: ["pendingBoonIds"],
      message: "Pending boons must not include an already selected boon",
    });
  }

  const awaitingChoice = run.status === "active" && run.phase === "boon";
  if (awaitingChoice && run.pendingBoonIds.length !== 3) {
    context.addIssue({
      code: "custom",
      path: ["pendingBoonIds"],
      message: "A boon choice must contain exactly three options",
    });
  }
  if (!awaitingChoice && run.pendingBoonIds.length !== 0) {
    context.addIssue({
      code: "custom",
      path: ["pendingBoonIds"],
      message: "Only an active boon phase may contain pending choices",
    });
  }
  if (run.status !== "active" && run.selectedBoonIds.length !== 0) {
    context.addIssue({
      code: "custom",
      path: ["selectedBoonIds"],
      message: "Finished runs must clear temporary boons",
    });
  }
});

export const bannerPityStateSchema = z.object({
  drawsSinceLegendary: nonNegativeInt,
  drawsSinceRare: nonNegativeInt,
  featuredGuaranteed: z.boolean(),
  totalDraws: nonNegativeInt,
});

export const tavernStateSchema = z.object({
  baseSeed: z.number().int(),
  history: z.array(z.object({
    id: idSchema,
    bannerId: idSchema,
    obtainedAt: isoDateSchema,
    kind: z.enum(["hero", "equipment"]),
    definitionId: idSchema,
    rarity: z.enum(["common", "advanced", "rare", "epic", "legendary"]),
    isNew: z.boolean(),
    isFeatured: z.boolean(),
    convertedShards: nonNegativeInt,
    equipmentUid: idSchema.optional(),
    guarantee: z.enum(["none", "rare", "legendary", "featured"]),
  })).max(100),
});

export const shopStateSchema = z.object({
  localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  purchases: z.record(idSchema, nonNegativeInt),
  purchasePeriods: z.record(idSchema, idSchema),
  refreshCount: nonNegativeInt,
  freeRefreshUsed: z.boolean(),
  rotationSeed: z.number().int(),
  offerIds: z.array(idSchema),
});

export const gameSettingsSchema = z.object({
  soundEnabled: z.boolean(),
  musicEnabled: z.boolean(),
  vibrationEnabled: z.boolean(),
  autoSkill: z.boolean(),
  skipRecruitAnimation: z.boolean(),
  reducedMotion: z.boolean(),
});

export const battleResultSummarySchema = z.object({
  outcome: z.enum(["victory", "defeat"]),
  stageId: idSchema,
  elapsedMs: nonNegativeInt,
  rewards: z.array(rewardSchema),
  defeatedEnemyIds: z.array(idSchema),
});

export const gameSaveSchema: z.ZodType<GameSave> = z.object({
  saveVersion: positiveInt,
  player: playerStateSchema,
  heroes: z.record(idSchema, ownedHeroSchema),
  equipment: z.array(ownedEquipmentSchema).superRefine((items, context) => {
    const uids = items.map((item) => item.uid);
    if (new Set(uids).size !== uids.length) {
      context.addIssue({ code: "custom", message: "Equipment UIDs must be unique" });
    }
  }),
  items: z.record(idSchema, nonNegativeInt),
  formation: formationSchema,
  unlockedHeroIds: z.array(idSchema),
  tavernPoolHeroIds: z.array(idSchema),
  clearedStageIds: z.array(idSchema),
  unlockedChapterIds: z.array(idSchema),
  currentRun: runStateSchema.optional(),
  bannerPity: z.record(idSchema, bannerPityStateSchema),
  tavernState: tavernStateSchema,
  shopState: shopStateSchema,
  settings: gameSettingsSchema,
  lastBattleResult: battleResultSummarySchema.optional(),
  pendingHeroReveal: z.object({
    heroId: idSchema,
    chapterId: idSchema,
  }).optional(),
  debugRngSeed: z.number().int().optional(),
  lastSavedAt: isoDateSchema,
}).superRefine((save, context) => {
  for (const [heroKey, ownedHero] of Object.entries(save.heroes)) {
    if (heroKey !== ownedHero.heroId) {
      context.addIssue({
        code: "custom",
        path: ["heroes", heroKey, "heroId"],
        message: "Owned hero record key must match heroId",
      });
    }
    if (getHeroById(ownedHero.heroId) === undefined) {
      context.addIssue({
        code: "custom",
        path: ["heroes", heroKey, "heroId"],
        message: "Owned hero definition does not exist",
      });
    }
    const levelCap = getHeroLevelCap(ownedHero.stars);
    if (levelCap > 0 && ownedHero.level > levelCap) {
      context.addIssue({
        code: "custom",
        path: ["heroes", heroKey, "level"],
        message: "Hero level must not exceed the current star cap",
      });
    }
  }

  for (const [lane, heroId] of Object.entries(save.formation)) {
    if (heroId !== null && save.heroes[heroId] === undefined) {
      context.addIssue({
        code: "custom",
        path: ["formation", lane],
        message: "Formation hero must be owned",
      });
    }
  }

  if (save.currentRun !== undefined) {
    save.currentRun.selectedHeroIds.forEach((heroId, index) => {
      if (save.heroes[heroId] === undefined) {
        context.addIssue({
          code: "custom",
          path: ["currentRun", "selectedHeroIds", index],
          message: "Run hero must be owned",
        });
      }
    });
  }

  if (save.pendingHeroReveal !== undefined) {
    if (save.heroes[save.pendingHeroReveal.heroId] === undefined) {
      context.addIssue({
        code: "custom",
        path: ["pendingHeroReveal", "heroId"],
        message: "A revealed hero must already be owned",
      });
    }
    if (getChapterById(save.pendingHeroReveal.chapterId) === undefined) {
      context.addIssue({
        code: "custom",
        path: ["pendingHeroReveal", "chapterId"],
        message: "Hero reveal chapter must exist",
      });
    }
  }

  if (new Set(save.clearedStageIds).size !== save.clearedStageIds.length) {
    context.addIssue({
      code: "custom",
      path: ["clearedStageIds"],
      message: "Cleared stage IDs must be unique",
    });
  }
  save.clearedStageIds.forEach((stageId, index) => {
    if (getStageById(stageId) === undefined) {
      context.addIssue({
        code: "custom",
        path: ["clearedStageIds", index],
        message: "Cleared stage must exist",
      });
    }
  });

  for (const [field, heroIds] of [
    ["unlockedHeroIds", save.unlockedHeroIds],
    ["tavernPoolHeroIds", save.tavernPoolHeroIds],
  ] as const) {
    if (new Set(heroIds).size !== heroIds.length) {
      context.addIssue({
        code: "custom",
        path: [field],
        message: "Hero ID lists must not contain duplicates",
      });
    }
    heroIds.forEach((heroId, index) => {
      if (getHeroById(heroId) === undefined) {
        context.addIssue({
          code: "custom",
          path: [field, index],
          message: "Hero definition does not exist",
        });
      }
    });
  }

  const equipmentByUid = new Map(save.equipment.map((item) => [item.uid, item]));
  const equippedUidOwners = new Map<string, string>();

  for (const [heroId, ownedHero] of Object.entries(save.heroes)) {
    for (const { field, slot } of EQUIPMENT_SLOT_FIELDS) {
      const uid = ownedHero.equipped[field];
      if (uid === undefined) {
        continue;
      }

      const previousOwner = equippedUidOwners.get(uid);
      if (previousOwner !== undefined) {
        context.addIssue({
          code: "custom",
          path: ["heroes", heroId, "equipped", field],
          message: `Equipment UID is already equipped by ${previousOwner}`,
        });
      } else {
        equippedUidOwners.set(uid, heroId);
      }

      const ownedEquipment = equipmentByUid.get(uid);
      if (ownedEquipment === undefined) {
        context.addIssue({
          code: "custom",
          path: ["heroes", heroId, "equipped", field],
          message: "Equipped UID does not exist in inventory",
        });
        continue;
      }

      const definition = getEquipmentById(ownedEquipment.equipmentId);
      if (definition === undefined) {
        context.addIssue({
          code: "custom",
          path: ["equipment", save.equipment.indexOf(ownedEquipment), "equipmentId"],
          message: "Equipment definition does not exist",
        });
      } else if (definition.slot !== slot) {
        context.addIssue({
          code: "custom",
          path: ["heroes", heroId, "equipped", field],
          message: `Equipment must use the ${definition.slot} slot`,
        });
      }

      if (ownedEquipment.equippedToHeroId !== heroId) {
        context.addIssue({
          code: "custom",
          path: ["equipment", save.equipment.indexOf(ownedEquipment), "equippedToHeroId"],
          message: "Equipment ownership link must match the hero slot",
        });
      }
    }
  }

  save.equipment.forEach((ownedEquipment, index) => {
    const definition = getEquipmentById(ownedEquipment.equipmentId);
    if (definition === undefined) {
      context.addIssue({
        code: "custom",
        path: ["equipment", index, "equipmentId"],
        message: "Equipment definition does not exist",
      });
      return;
    }
    if (ownedEquipment.level > definition.maxLevel) {
      context.addIssue({
        code: "custom",
        path: ["equipment", index, "level"],
        message: "Equipment level must not exceed its definition cap",
      });
    }
    if (ownedEquipment.stars > definition.maxStars) {
      context.addIssue({
        code: "custom",
        path: ["equipment", index, "stars"],
        message: "Equipment stars must not exceed its definition cap",
      });
    }

    const equippedHeroId = ownedEquipment.equippedToHeroId;
    if (equippedHeroId === undefined) {
      return;
    }
    const equippedHero = save.heroes[equippedHeroId];
    if (equippedHero === undefined) {
      context.addIssue({
        code: "custom",
        path: ["equipment", index, "equippedToHeroId"],
        message: "Equipment can only be assigned to an owned hero",
      });
      return;
    }

    const slotField = EQUIPMENT_SLOT_FIELDS.find(({ slot }) => slot === definition.slot)?.field;
    if (slotField === undefined || equippedHero.equipped[slotField] !== ownedEquipment.uid) {
      context.addIssue({
        code: "custom",
        path: ["equipment", index, "equippedToHeroId"],
        message: "Hero and equipment assignment links must be bidirectional",
      });
    }
  });
});

export const legacyGameSaveV1Schema = z.object({
  saveVersion: z.literal(1),
}).passthrough();

export type ValidatedGameSave = z.infer<typeof gameSaveSchema>;
