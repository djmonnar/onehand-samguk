import { ECONOMY } from "@/data/economy";
import { EQUIPMENT } from "@/data/equipment";
import {
  SHOP_FIXED_OFFER_IDS,
  SHOP_OFFER_SLOTS,
  SHOP_PRODUCTS,
  SHOP_PRODUCT_IDS,
  getShopProductById,
} from "@/data/shop";
import { SeededRng, deriveSeed } from "@/game/rng";
import { applyRewards, spend } from "@/services/economy-service";
import type {
  GameSave,
  OwnedEquipment,
  PurchaseLimitPeriod,
  Rarity,
  ShopProductDefinition,
  ShopTab,
} from "@/types";

export type ShopFailureReason =
  | "unknown-product"
  | "not-offered"
  | "limit-reached"
  | "insufficient-currency"
  | "inventory-full"
  | "stamina-capacity"
  | "hero-selection-required"
  | "hero-not-owned";

export interface ShopPurchaseRequest {
  productId: string;
  selectedHeroId?: string;
}

export interface ShopServiceOptions {
  now?: Date;
  inventoryCapacity?: number;
}

export type ShopPurchaseTransaction =
  | {
      ok: true;
      nextSave: GameSave;
      product: ShopProductDefinition;
      purchaseCount: number;
      remaining: number;
      grantedEquipmentId?: string;
      grantedEquipmentUid?: string;
      grantedHeroId?: string;
      grantedHeroShards?: number;
    }
  | {
      ok: false;
      reason: ShopFailureReason;
      required?: number;
      available?: number;
      currency?: ShopProductDefinition["price"]["currency"];
    };

export type ShopRefreshTransaction =
  | {
      ok: true;
      nextSave: GameSave;
      paidGold: number;
      free: boolean;
      offerIds: string[];
    }
  | {
      ok: false;
      reason: "insufficient-currency";
      required: number;
      available: number;
      currency: "gold";
    };

const TAB_ORDER: readonly ShopTab[] = [
  "featured",
  "general",
  "currency",
  "package",
];

const SHOP_CHEST_RARITY_WEIGHTS: Readonly<Record<Exclude<Rarity, "common">, number>> = {
  advanced: 0.6,
  rare: 0.28,
  epic: 0.1,
  legendary: 0.02,
};

export function getLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getLocalWeekKey(date: Date): string {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const daysSinceMonday = (monday.getDay() + 6) % 7;
  monday.setDate(monday.getDate() - daysSinceMonday);
  return getLocalDateKey(monday);
}

export function getNextLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
}

export function getShopPurchasePeriodKey(
  period: PurchaseLimitPeriod,
  date: Date,
): string {
  if (period === "permanent") {
    return "permanent";
  }
  if (period === "weekly") {
    return `weekly:${getLocalWeekKey(date)}`;
  }
  return `daily:${getLocalDateKey(date)}`;
}

function hasValidOffers(offerIds: readonly string[]): boolean {
  return offerIds.length > 0 &&
    new Set(offerIds).size === offerIds.length &&
    offerIds.every((id) => getShopProductById(id) !== undefined);
}

export function composeShopOfferIds(seed: number): string[] {
  const rng = new SeededRng(seed);
  const fixedSet = new Set<string>(SHOP_FIXED_OFFER_IDS);
  const offers: string[] = [...SHOP_FIXED_OFFER_IDS];

  for (const tab of TAB_ORDER) {
    const target = SHOP_OFFER_SLOTS[tab];
    const alreadyIncluded = offers.reduce((count, id) => {
      const product = getShopProductById(id);
      return count + (product?.tab === tab ? 1 : 0);
    }, 0);
    const candidates = SHOP_PRODUCTS.filter(
      (product) => product.tab === tab && !fixedSet.has(product.id),
    );
    const shuffled = rng.shuffle(candidates);
    const needed = Math.max(0, target - alreadyIncluded);
    offers.push(...shuffled.slice(0, needed).map((product) => product.id));
  }

  return offers;
}

function normalizedPurchaseState(save: Readonly<GameSave>, now: Date): {
  purchases: Record<string, number>;
  purchasePeriods: Record<string, string>;
} {
  const purchases = { ...save.shopState.purchases };
  const purchasePeriods = { ...save.shopState.purchasePeriods };
  for (const product of SHOP_PRODUCTS) {
    const expectedPeriod = getShopPurchasePeriodKey(product.limitPeriod, now);
    if (purchasePeriods[product.id] !== expectedPeriod) {
      purchases[product.id] = 0;
      purchasePeriods[product.id] = expectedPeriod;
    }
  }
  return { purchases, purchasePeriods };
}

export function syncShopForDate(
  save: Readonly<GameSave>,
  now = new Date(),
): GameSave {
  const localDate = getLocalDateKey(now);
  const dayChanged = save.shopState.localDate !== localDate;
  const normalized = normalizedPurchaseState(save, now);
  const rotationSeed = dayChanged
    ? deriveSeed(save.shopState.rotationSeed, `shop-day:${localDate}`)
    : save.shopState.rotationSeed;
  const offerIds = dayChanged || !hasValidOffers(save.shopState.offerIds)
    ? composeShopOfferIds(rotationSeed)
    : [...save.shopState.offerIds];

  return {
    ...save,
    shopState: {
      ...save.shopState,
      localDate,
      purchases: normalized.purchases,
      purchasePeriods: normalized.purchasePeriods,
      refreshCount: dayChanged ? 0 : save.shopState.refreshCount,
      freeRefreshUsed: dayChanged ? false : save.shopState.freeRefreshUsed,
      rotationSeed,
      offerIds,
    },
  };
}

export function getShopOffers(
  save: Readonly<GameSave>,
  now = new Date(),
): ShopProductDefinition[] {
  const synced = syncShopForDate(save, now);
  return synced.shopState.offerIds
    .map((id) => getShopProductById(id))
    .filter((product): product is ShopProductDefinition => product !== undefined);
}

export function getShopPurchaseCount(
  save: Readonly<GameSave>,
  productId: string,
  now = new Date(),
): number {
  const product = getShopProductById(productId);
  if (product === undefined) {
    return 0;
  }
  const expectedPeriod = getShopPurchasePeriodKey(product.limitPeriod, now);
  return save.shopState.purchasePeriods[productId] === expectedPeriod
    ? save.shopState.purchases[productId] ?? 0
    : 0;
}

export function getShopRemainingPurchases(
  save: Readonly<GameSave>,
  productId: string,
  now = new Date(),
): number {
  const product = getShopProductById(productId);
  if (product === undefined) {
    return 0;
  }
  return Math.max(0, product.purchaseLimit - getShopPurchaseCount(save, productId, now));
}

export function getShopRefreshCost(save: Readonly<GameSave>): number {
  if (!save.shopState.freeRefreshUsed) {
    return 0;
  }
  const paidRefreshes = Math.max(0, save.shopState.refreshCount - 1);
  return ECONOMY.shopRefreshBaseGoldCost +
    paidRefreshes * ECONOMY.shopRefreshGoldStep;
}

export function refreshShop(
  save: Readonly<GameSave>,
  now = new Date(),
): ShopRefreshTransaction {
  const synced = syncShopForDate(save, now);
  const cost = getShopRefreshCost(synced);
  const player = cost === 0
    ? { ...synced.player }
    : spend(synced.player, { currency: "gold", amount: cost });
  if (player === null) {
    return {
      ok: false,
      reason: "insufficient-currency",
      required: cost,
      available: synced.player.gold,
      currency: "gold",
    };
  }

  const refreshCount = synced.shopState.refreshCount + 1;
  const rotationSeed = deriveSeed(
    synced.shopState.rotationSeed,
    `shop-refresh:${synced.shopState.localDate}:${refreshCount}`,
  );
  const offerIds = composeShopOfferIds(rotationSeed);
  const nextSave: GameSave = {
    ...synced,
    player,
    shopState: {
      ...synced.shopState,
      refreshCount,
      freeRefreshUsed: true,
      rotationSeed,
      offerIds,
    },
  };

  return {
    ok: true,
    nextSave,
    paidGold: cost,
    free: cost === 0,
    offerIds,
  };
}

function sampleChestRarity(rng: SeededRng): Exclude<Rarity, "common"> {
  const roll = rng.next();
  let cumulative = 0;
  for (const rarity of ["legendary", "epic", "rare", "advanced"] as const) {
    cumulative += SHOP_CHEST_RARITY_WEIGHTS[rarity];
    if (roll < cumulative) {
      return rarity;
    }
  }
  return "advanced";
}

function uniqueShopEquipmentUid(
  productId: string,
  periodKey: string,
  purchaseOrdinal: number,
  occupied: ReadonlySet<string>,
): string {
  const safePeriod = periodKey.replace(/[^a-zA-Z0-9-]/g, "-");
  const base = `shop-${productId}-${safePeriod}-${purchaseOrdinal}`;
  let uid = base;
  let suffix = 2;
  while (occupied.has(uid)) {
    uid = `${base}-${suffix}`;
    suffix += 1;
  }
  return uid;
}

function grantRandomEquipment(
  save: Readonly<GameSave>,
  productId: string,
  periodKey: string,
  purchaseOrdinal: number,
  now: Date,
): { nextSave: GameSave; equipmentId: string; equipmentUid: string } {
  const rng = new SeededRng(deriveSeed(
    save.shopState.rotationSeed,
    `${productId}:${periodKey}:${purchaseOrdinal}`,
  ));
  const rarity = sampleChestRarity(rng);
  const candidates = EQUIPMENT.filter((definition) => definition.rarity === rarity);
  if (candidates.length === 0) {
    throw new RangeError(`No shop equipment candidate exists for ${rarity}`);
  }
  const definition = candidates[rng.int(0, candidates.length - 1)];
  const occupied = new Set(save.equipment.map((item) => item.uid));
  const uid = uniqueShopEquipmentUid(productId, periodKey, purchaseOrdinal, occupied);
  const owned: OwnedEquipment = {
    uid,
    equipmentId: definition.id,
    level: 1,
    stars: 1,
    locked: false,
    obtainedAt: now.toISOString(),
  };
  return {
    nextSave: {
      ...save,
      equipment: [...save.equipment, owned],
    },
    equipmentId: definition.id,
    equipmentUid: uid,
  };
}

export function purchaseShopProduct(
  save: Readonly<GameSave>,
  request: ShopPurchaseRequest,
  options: ShopServiceOptions = {},
): ShopPurchaseTransaction {
  const now = options.now ?? new Date();
  const synced = syncShopForDate(save, now);
  const product = getShopProductById(request.productId);
  if (product === undefined) {
    return { ok: false, reason: "unknown-product" };
  }
  if (!synced.shopState.offerIds.includes(product.id)) {
    return { ok: false, reason: "not-offered" };
  }

  const periodKey = getShopPurchasePeriodKey(product.limitPeriod, now);
  const currentCount = getShopPurchaseCount(synced, product.id, now);
  if (currentCount >= product.purchaseLimit) {
    return { ok: false, reason: "limit-reached" };
  }

  if (product.id === SHOP_PRODUCT_IDS.heroShardSelector) {
    if (request.selectedHeroId === undefined) {
      return { ok: false, reason: "hero-selection-required" };
    }
    if (synced.heroes[request.selectedHeroId] === undefined) {
      return { ok: false, reason: "hero-not-owned" };
    }
  }

  if (
    product.id === SHOP_PRODUCT_IDS.randomEquipmentChest &&
    synced.equipment.length >= (options.inventoryCapacity ?? ECONOMY.inventoryCapacity)
  ) {
    return {
      ok: false,
      reason: "inventory-full",
      required: 1,
      available: 0,
    };
  }

  const staminaReward = product.rewards.reduce(
    (total, reward) => total + (
      reward.kind === "currency" && reward.currency === "stamina"
        ? reward.amount
        : 0
    ),
    0,
  );
  const staminaCapacity = Math.max(
    0,
    synced.player.maxStamina - synced.player.stamina,
  );
  if (staminaReward > staminaCapacity) {
    return {
      ok: false,
      reason: "stamina-capacity",
      required: staminaReward,
      available: staminaCapacity,
    };
  }

  const player = spend(synced.player, product.price);
  if (player === null) {
    return {
      ok: false,
      reason: "insufficient-currency",
      required: product.price.amount,
      available: synced.player[product.price.currency],
      currency: product.price.currency,
    };
  }

  const purchaseCount = currentCount + 1;
  let rewardedSave: GameSave = { ...synced, player };
  let grantedEquipmentId: string | undefined;
  let grantedEquipmentUid: string | undefined;
  let grantedHeroId: string | undefined;
  let grantedHeroShards: number | undefined;

  if (product.id === SHOP_PRODUCT_IDS.randomEquipmentChest) {
    const grant = grantRandomEquipment(
      rewardedSave,
      product.id,
      periodKey,
      purchaseCount,
      now,
    );
    rewardedSave = grant.nextSave;
    grantedEquipmentId = grant.equipmentId;
    grantedEquipmentUid = grant.equipmentUid;
  } else if (product.id === SHOP_PRODUCT_IDS.heroShardSelector) {
    const heroId = request.selectedHeroId;
    if (heroId === undefined) {
      return { ok: false, reason: "hero-selection-required" };
    }
    const owned = rewardedSave.heroes[heroId];
    if (owned === undefined) {
      return { ok: false, reason: "hero-not-owned" };
    }
    grantedHeroId = heroId;
    grantedHeroShards = 20;
    rewardedSave = {
      ...rewardedSave,
      heroes: {
        ...rewardedSave.heroes,
        [heroId]: {
          ...owned,
          shards: owned.shards + grantedHeroShards,
        },
      },
    };
  } else {
    rewardedSave = applyRewards(rewardedSave, product.rewards);
  }

  const nextSave: GameSave = {
    ...rewardedSave,
    shopState: {
      ...rewardedSave.shopState,
      purchases: {
        ...rewardedSave.shopState.purchases,
        [product.id]: purchaseCount,
      },
      purchasePeriods: {
        ...rewardedSave.shopState.purchasePeriods,
        [product.id]: periodKey,
      },
    },
  };

  return {
    ok: true,
    nextSave,
    product,
    purchaseCount,
    remaining: product.purchaseLimit - purchaseCount,
    ...(grantedEquipmentId === undefined ? {} : { grantedEquipmentId }),
    ...(grantedEquipmentUid === undefined ? {} : { grantedEquipmentUid }),
    ...(grantedHeroId === undefined ? {} : { grantedHeroId }),
    ...(grantedHeroShards === undefined ? {} : { grantedHeroShards }),
  };
}
