import {
  EQUIPMENT_ENHANCEMENT_REFUND_RATE,
  getEquipmentEnhanceStepCost,
  getEquipmentStatMultiplier,
} from "@/data/progression";
import { getEquipmentById } from "@/data/equipment";
import type {
  BattleStats,
  EquipmentDefinition,
  EquipmentSlot,
  EquippedItems,
  GameSave,
  OwnedEquipment,
  OwnedHero,
  Rarity,
} from "@/types";

export type EquipmentFailureReason =
  | "equipment-not-found"
  | "equipment-definition-missing"
  | "hero-not-owned"
  | "equipment-link-invalid"
  | "slot-empty"
  | "equipment-not-equipped"
  | "invalid-equipment-state"
  | "invalid-target-level"
  | "max-level"
  | "insufficient-gold"
  | "insufficient-refine-stones"
  | "empty-selection"
  | "duplicate-uid"
  | "equipment-locked"
  | "equipment-equipped"
  | "high-rarity-confirmation-required"
  | "unsafe-balance"
  | "fusion-requires-three"
  | "different-equipment"
  | "different-stars"
  | "max-stars"
  | "fusion-confirmation-required"
  | "not-enough-fusion-materials";

export interface EquipmentFailure<TPreview = never> {
  ok: false;
  reason: EquipmentFailureReason;
  uid?: string;
  preview?: TPreview;
}

export type EquipmentPreviewResult<TPreview> =
  | { ok: true; preview: TPreview }
  | EquipmentFailure<TPreview>;

export type EquipmentMutationResult<TPreview> =
  | { ok: true; save: GameSave; preview: TPreview }
  | EquipmentFailure<TPreview>;

export interface EquipmentEquipPreview {
  uid: string;
  heroId: string;
  slot: EquipmentSlot;
  previousHeroId?: string;
  displacedUid?: string;
  exclusiveEffectActive: boolean;
}

export interface EquipmentUnequipPreview {
  uid: string;
  heroId: string;
  slot: EquipmentSlot;
}

export interface EquipmentEnhancementPreview {
  uid: string;
  levelBefore: number;
  levelAfter: number;
  maxLevel: number;
  goldCost: number;
  refineStonesCost: number;
  availableGold: number;
  availableRefineStones: number;
  missingGold: number;
  missingRefineStones: number;
  statsBefore: Partial<BattleStats>;
  statsAfter: Partial<BattleStats>;
  canAfford: boolean;
}

export interface EquipmentLockPreview {
  uid: string;
  lockedBefore: boolean;
  lockedAfter: boolean;
}

export interface EquipmentSalePreview {
  uids: string[];
  itemCount: number;
  gold: number;
  refineStones: number;
  requiresHighRarityConfirmation: boolean;
}

export interface EquipmentFusionPreview {
  targetUid: string;
  ingredientUids: [string, string];
  equipmentId: string;
  starsBefore: number;
  starsAfter: number;
  levelAfter: number;
  resultStats: Partial<BattleStats>;
}

interface EquipmentLookup {
  ok: true;
  item: OwnedEquipment;
  index: number;
  definition: EquipmentDefinition;
}

const SLOT_FIELD: Readonly<Record<EquipmentSlot, keyof EquippedItems>> = {
  weapon: "weaponUid",
  armor: "armorUid",
  treasure: "treasureUid",
};

const HIGH_RARITIES = new Set<Rarity>(["epic", "legendary"]);
const INTEGER_STATS = new Set<keyof BattleStats>([
  "maxHp",
  "attack",
  "defense",
  "attackIntervalMs",
  "range",
  "moveSpeed",
]);

function equipmentFailure<TPreview>(
  reason: EquipmentFailureReason,
  uid?: string,
  preview?: TPreview,
): EquipmentFailure<TPreview> {
  return {
    ok: false,
    reason,
    ...(uid === undefined ? {} : { uid }),
    ...(preview === undefined ? {} : { preview }),
  };
}

function lookupEquipment(
  save: Readonly<GameSave>,
  uid: string,
): EquipmentLookup | EquipmentFailure {
  const index = save.equipment.findIndex((item) => item.uid === uid);
  if (index < 0) {
    return equipmentFailure("equipment-not-found", uid);
  }
  const item = save.equipment[index];
  const definition = getEquipmentById(item.equipmentId);
  if (definition === undefined) {
    return equipmentFailure("equipment-definition-missing", uid);
  }
  if (
    !Number.isSafeInteger(item.level) ||
    item.level < 1 ||
    item.level > definition.maxLevel ||
    !Number.isSafeInteger(item.stars) ||
    item.stars < 1 ||
    item.stars > definition.maxStars
  ) {
    return equipmentFailure("invalid-equipment-state", uid);
  }
  return { ok: true, item, index, definition };
}

function clearEquipmentOwner(item: OwnedEquipment): OwnedEquipment {
  const copy = { ...item };
  delete copy.equippedToHeroId;
  return copy;
}

function clearHeroSlot(hero: OwnedHero, slot: EquipmentSlot): OwnedHero {
  const equipped = { ...hero.equipped };
  delete equipped[SLOT_FIELD[slot]];
  return { ...hero, equipped };
}

function setHeroSlot(
  hero: OwnedHero,
  slot: EquipmentSlot,
  uid: string,
): OwnedHero {
  return {
    ...hero,
    equipped: {
      ...hero.equipped,
      [SLOT_FIELD[slot]]: uid,
    },
  };
}

function addSafe(left: number, right: number): number | undefined {
  const sum = left + right;
  return Number.isSafeInteger(sum) ? sum : undefined;
}

export function resolveEquipmentStats(
  definition: EquipmentDefinition,
  owned: Pick<OwnedEquipment, "level" | "stars">,
): Partial<BattleStats> {
  const multiplier =
    getEquipmentStatMultiplier(owned.level) *
    (1 + Math.max(0, owned.stars - 1) * 0.12);
  const stats: Partial<BattleStats> = {};
  for (const rawKey of Object.keys(definition.baseStats)) {
    const key = rawKey as keyof BattleStats;
    const baseValue = definition.baseStats[key];
    if (baseValue === undefined) {
      continue;
    }
    const scaled = baseValue * multiplier;
    Object.assign(stats, {
      [key]: INTEGER_STATS.has(key) ? Math.round(scaled) : scaled,
    });
  }
  return stats;
}

export function isExclusiveEffectActive(
  definition: EquipmentDefinition,
  heroId: string,
): boolean {
  return definition.exclusiveHeroId !== undefined &&
    definition.exclusiveHeroId === heroId;
}

export function equipEquipment(
  save: Readonly<GameSave>,
  heroId: string,
  uid: string,
): EquipmentMutationResult<EquipmentEquipPreview> {
  const lookup = lookupEquipment(save, uid);
  if (!lookup.ok) {
    return lookup;
  }
  const hero = save.heroes[heroId];
  if (hero === undefined) {
    return equipmentFailure("hero-not-owned", uid);
  }

  const { item, definition, index } = lookup;
  const slot = definition.slot;
  const slotField = SLOT_FIELD[slot];
  const currentUid = hero.equipped[slotField];
  const previousHeroId = item.equippedToHeroId;
  const preview: EquipmentEquipPreview = {
    uid,
    heroId,
    slot,
    ...(previousHeroId === undefined ? {} : { previousHeroId }),
    ...(currentUid === undefined || currentUid === uid
      ? {}
      : { displacedUid: currentUid }),
    exclusiveEffectActive: isExclusiveEffectActive(definition, heroId),
  };

  if (previousHeroId === heroId && currentUid === uid) {
    return { ok: true, save: save as GameSave, preview };
  }

  const equipment = [...save.equipment];
  const heroes: Record<string, OwnedHero> = { ...save.heroes };

  if (previousHeroId !== undefined) {
    const previousHero = heroes[previousHeroId];
    if (
      previousHero === undefined ||
      previousHero.equipped[slotField] !== uid
    ) {
      return equipmentFailure("equipment-link-invalid", uid);
    }
    heroes[previousHeroId] = clearHeroSlot(previousHero, slot);
  }

  const targetHero = heroes[heroId];
  const displacedUid = targetHero.equipped[slotField];
  if (displacedUid !== undefined && displacedUid !== uid) {
    const displaced = lookupEquipment(save, displacedUid);
    if (!displaced.ok || displaced.item.equippedToHeroId !== heroId) {
      return equipmentFailure("equipment-link-invalid", displacedUid);
    }
    equipment[displaced.index] = clearEquipmentOwner(displaced.item);
  }

  heroes[heroId] = setHeroSlot(heroes[heroId], slot, uid);
  equipment[index] = { ...item, equippedToHeroId: heroId };

  return {
    ok: true,
    preview,
    save: { ...save, heroes, equipment },
  };
}

export function unequipEquipment(
  save: Readonly<GameSave>,
  heroId: string,
  slot: EquipmentSlot,
): EquipmentMutationResult<EquipmentUnequipPreview> {
  const hero = save.heroes[heroId];
  if (hero === undefined) {
    return equipmentFailure("hero-not-owned");
  }
  const uid = hero.equipped[SLOT_FIELD[slot]];
  if (uid === undefined) {
    return equipmentFailure("slot-empty");
  }
  const lookup = lookupEquipment(save, uid);
  if (
    !lookup.ok ||
    lookup.definition.slot !== slot ||
    lookup.item.equippedToHeroId !== heroId
  ) {
    return equipmentFailure("equipment-link-invalid", uid);
  }

  const equipment = [...save.equipment];
  equipment[lookup.index] = clearEquipmentOwner(lookup.item);
  const preview: EquipmentUnequipPreview = { uid, heroId, slot };
  return {
    ok: true,
    preview,
    save: {
      ...save,
      heroes: {
        ...save.heroes,
        [heroId]: clearHeroSlot(hero, slot),
      },
      equipment,
    },
  };
}

export function unequipEquipmentByUid(
  save: Readonly<GameSave>,
  uid: string,
): EquipmentMutationResult<EquipmentUnequipPreview> {
  const lookup = lookupEquipment(save, uid);
  if (!lookup.ok) {
    return lookup;
  }
  if (lookup.item.equippedToHeroId === undefined) {
    return equipmentFailure("equipment-not-equipped", uid);
  }
  return unequipEquipment(
    save,
    lookup.item.equippedToHeroId,
    lookup.definition.slot,
  );
}

export function previewEquipmentEnhancement(
  save: Readonly<GameSave>,
  uid: string,
  targetLevel: number,
): EquipmentPreviewResult<EquipmentEnhancementPreview> {
  const lookup = lookupEquipment(save, uid);
  if (!lookup.ok) {
    return lookup;
  }
  const { item, definition } = lookup;
  if (item.level >= definition.maxLevel) {
    return equipmentFailure("max-level", uid);
  }
  if (!Number.isSafeInteger(targetLevel) || targetLevel <= item.level) {
    return equipmentFailure("invalid-target-level", uid);
  }
  if (targetLevel > definition.maxLevel) {
    return equipmentFailure("max-level", uid);
  }

  let goldCost = 0;
  let refineStonesCost = 0;
  for (let level = item.level; level < targetLevel; level += 1) {
    const cost = getEquipmentEnhanceStepCost(definition.rarity, level);
    goldCost += cost.gold;
    refineStonesCost += cost.refineStones;
  }
  const missingGold = Math.max(0, goldCost - save.player.gold);
  const missingRefineStones = Math.max(
    0,
    refineStonesCost - save.player.refineStones,
  );
  const preview: EquipmentEnhancementPreview = {
    uid,
    levelBefore: item.level,
    levelAfter: targetLevel,
    maxLevel: definition.maxLevel,
    goldCost,
    refineStonesCost,
    availableGold: save.player.gold,
    availableRefineStones: save.player.refineStones,
    missingGold,
    missingRefineStones,
    statsBefore: resolveEquipmentStats(definition, item),
    statsAfter: resolveEquipmentStats(definition, {
      ...item,
      level: targetLevel,
    }),
    canAfford: missingGold === 0 && missingRefineStones === 0,
  };
  return { ok: true, preview };
}

export function enhanceEquipment(
  save: Readonly<GameSave>,
  uid: string,
  targetLevel: number,
): EquipmentMutationResult<EquipmentEnhancementPreview> {
  const result = previewEquipmentEnhancement(save, uid, targetLevel);
  if (!result.ok) {
    return result;
  }
  const { preview } = result;
  if (preview.missingRefineStones > 0) {
    return equipmentFailure(
      "insufficient-refine-stones",
      uid,
      preview,
    );
  }
  if (preview.missingGold > 0) {
    return equipmentFailure("insufficient-gold", uid, preview);
  }

  return {
    ok: true,
    preview,
    save: {
      ...save,
      player: {
        ...save.player,
        gold: save.player.gold - preview.goldCost,
        refineStones:
          save.player.refineStones - preview.refineStonesCost,
      },
      equipment: save.equipment.map((item) =>
        item.uid === uid ? { ...item, level: targetLevel } : item,
      ),
    },
  };
}

export function setEquipmentLocked(
  save: Readonly<GameSave>,
  uid: string,
  locked: boolean,
): EquipmentMutationResult<EquipmentLockPreview> {
  const lookup = lookupEquipment(save, uid);
  if (!lookup.ok) {
    return lookup;
  }
  const preview: EquipmentLockPreview = {
    uid,
    lockedBefore: lookup.item.locked,
    lockedAfter: locked,
  };
  if (lookup.item.locked === locked) {
    return { ok: true, save: save as GameSave, preview };
  }
  return {
    ok: true,
    preview,
    save: {
      ...save,
      equipment: save.equipment.map((item) =>
        item.uid === uid ? { ...item, locked } : item,
      ),
    },
  };
}

function enhancementInvestment(
  definition: EquipmentDefinition,
  level: number,
): { gold: number; refineStones: number } {
  let gold = 0;
  let refineStones = 0;
  for (let currentLevel = 1; currentLevel < level; currentLevel += 1) {
    const cost = getEquipmentEnhanceStepCost(
      definition.rarity,
      currentLevel,
    );
    gold += cost.gold;
    refineStones += cost.refineStones;
  }
  return { gold, refineStones };
}

export function calculateEquipmentSellReturn(
  definition: EquipmentDefinition,
  owned: Pick<OwnedEquipment, "level" | "stars">,
): { gold: number; refineStones: number } {
  const copyValueMultiplier = 3 ** Math.max(0, owned.stars - 1);
  const investment = enhancementInvestment(definition, owned.level);
  return {
    gold:
      definition.sellValue.gold * copyValueMultiplier +
      Math.floor(investment.gold * EQUIPMENT_ENHANCEMENT_REFUND_RATE),
    refineStones:
      definition.sellValue.refineStone * copyValueMultiplier +
      Math.floor(
        investment.refineStones * EQUIPMENT_ENHANCEMENT_REFUND_RATE,
      ),
  };
}

export function previewEquipmentSale(
  save: Readonly<GameSave>,
  uids: readonly string[],
): EquipmentPreviewResult<EquipmentSalePreview> {
  if (uids.length === 0) {
    return equipmentFailure("empty-selection");
  }
  if (new Set(uids).size !== uids.length) {
    return equipmentFailure("duplicate-uid");
  }

  let gold = 0;
  let refineStones = 0;
  let requiresHighRarityConfirmation = false;
  for (const uid of uids) {
    const lookup = lookupEquipment(save, uid);
    if (!lookup.ok) {
      return lookup;
    }
    if (lookup.item.locked) {
      return equipmentFailure("equipment-locked", uid);
    }
    if (lookup.item.equippedToHeroId !== undefined) {
      return equipmentFailure("equipment-equipped", uid);
    }
    const sale = calculateEquipmentSellReturn(
      lookup.definition,
      lookup.item,
    );
    gold += sale.gold;
    refineStones += sale.refineStones;
    requiresHighRarityConfirmation ||= HIGH_RARITIES.has(
      lookup.definition.rarity,
    );
  }

  return {
    ok: true,
    preview: {
      uids: [...uids],
      itemCount: uids.length,
      gold,
      refineStones,
      requiresHighRarityConfirmation,
    },
  };
}

export function sellEquipment(
  save: Readonly<GameSave>,
  uids: readonly string[],
  options: { confirmHighRarity?: boolean } = {},
): EquipmentMutationResult<EquipmentSalePreview> {
  const result = previewEquipmentSale(save, uids);
  if (!result.ok) {
    return result;
  }
  const { preview } = result;
  if (
    preview.requiresHighRarityConfirmation &&
    options.confirmHighRarity !== true
  ) {
    return equipmentFailure(
      "high-rarity-confirmation-required",
      undefined,
      preview,
    );
  }
  const gold = addSafe(save.player.gold, preview.gold);
  const refineStones = addSafe(
    save.player.refineStones,
    preview.refineStones,
  );
  if (gold === undefined || refineStones === undefined) {
    return equipmentFailure("unsafe-balance", undefined, preview);
  }

  const removed = new Set(uids);
  return {
    ok: true,
    preview,
    save: {
      ...save,
      player: { ...save.player, gold, refineStones },
      equipment: save.equipment.filter((item) => !removed.has(item.uid)),
    },
  };
}

export function findFusionIngredients(
  save: Readonly<GameSave>,
  targetUid: string,
): EquipmentPreviewResult<OwnedEquipment[]> {
  const target = lookupEquipment(save, targetUid);
  if (!target.ok) {
    return target;
  }
  if (target.item.locked) {
    return equipmentFailure("equipment-locked", targetUid);
  }
  if (target.item.equippedToHeroId !== undefined) {
    return equipmentFailure("equipment-equipped", targetUid);
  }
  if (target.item.stars >= target.definition.maxStars) {
    return equipmentFailure("max-stars", targetUid);
  }

  const candidates = save.equipment
    .filter(
      (item) =>
        item.uid !== targetUid &&
        item.equipmentId === target.item.equipmentId &&
        item.stars === target.item.stars &&
        !item.locked &&
        item.equippedToHeroId === undefined,
    )
    .sort(
      (left, right) =>
        left.level - right.level ||
        left.obtainedAt.localeCompare(right.obtainedAt) ||
        left.uid.localeCompare(right.uid),
    )
    .map((item) => ({ ...item }));
  return { ok: true, preview: candidates };
}

export function autoSelectFusionUids(
  save: Readonly<GameSave>,
  targetUid: string,
): EquipmentPreviewResult<[string, string, string]> {
  const result = findFusionIngredients(save, targetUid);
  if (!result.ok) {
    return equipmentFailure(result.reason, result.uid);
  }
  if (result.preview.length < 2) {
    return equipmentFailure("not-enough-fusion-materials", targetUid);
  }
  return {
    ok: true,
    preview: [targetUid, result.preview[0].uid, result.preview[1].uid],
  };
}

export function previewEquipmentFusion(
  save: Readonly<GameSave>,
  uids: readonly string[],
): EquipmentPreviewResult<EquipmentFusionPreview> {
  if (uids.length !== 3) {
    return equipmentFailure("fusion-requires-three");
  }
  if (new Set(uids).size !== 3) {
    return equipmentFailure("duplicate-uid");
  }

  const lookups: EquipmentLookup[] = [];
  for (const uid of uids) {
    const lookup = lookupEquipment(save, uid);
    if (!lookup.ok) {
      return lookup;
    }
    if (lookup.item.locked) {
      return equipmentFailure("equipment-locked", uid);
    }
    if (lookup.item.equippedToHeroId !== undefined) {
      return equipmentFailure("equipment-equipped", uid);
    }
    lookups.push(lookup);
  }

  const target = lookups[0];
  if (lookups.some(({ item }) => item.equipmentId !== target.item.equipmentId)) {
    return equipmentFailure("different-equipment");
  }
  if (lookups.some(({ item }) => item.stars !== target.item.stars)) {
    return equipmentFailure("different-stars");
  }
  if (target.item.stars >= target.definition.maxStars) {
    return equipmentFailure("max-stars", target.item.uid);
  }

  const levelAfter = Math.max(...lookups.map(({ item }) => item.level));
  const resultItem: OwnedEquipment = {
    ...target.item,
    level: levelAfter,
    stars: target.item.stars + 1,
  };
  return {
    ok: true,
    preview: {
      targetUid: target.item.uid,
      ingredientUids: [lookups[1].item.uid, lookups[2].item.uid],
      equipmentId: target.item.equipmentId,
      starsBefore: target.item.stars,
      starsAfter: resultItem.stars,
      levelAfter,
      resultStats: resolveEquipmentStats(target.definition, resultItem),
    },
  };
}

export function fuseEquipment(
  save: Readonly<GameSave>,
  uids: readonly string[],
  options: { confirmed?: boolean } = {},
): EquipmentMutationResult<EquipmentFusionPreview> {
  const result = previewEquipmentFusion(save, uids);
  if (!result.ok) {
    return result;
  }
  const { preview } = result;
  if (options.confirmed !== true) {
    return equipmentFailure(
      "fusion-confirmation-required",
      preview.targetUid,
      preview,
    );
  }

  const ingredients = new Set(preview.ingredientUids);
  return {
    ok: true,
    preview,
    save: {
      ...save,
      equipment: save.equipment.flatMap((item) => {
        if (ingredients.has(item.uid)) {
          return [];
        }
        if (item.uid === preview.targetUid) {
          return [
            {
              ...item,
              level: preview.levelAfter,
              stars: preview.starsAfter,
            },
          ];
        }
        return [item];
      }),
    },
  };
}
