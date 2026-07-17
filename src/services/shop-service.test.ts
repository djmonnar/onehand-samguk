import { describe, expect, it } from "vitest";
import {
  HERO_IDS,
  SHOP_PRODUCT_IDS,
  createInitialSave,
  getShopProductById,
} from "@/data";
import type { GameSave } from "@/types";
import { gameSaveSchema } from "@/schemas";
import {
  composeShopOfferIds,
  getLocalDateKey,
  getLocalWeekKey,
  getShopOffers,
  getShopPurchaseCount,
  getShopPurchasePeriodKey,
  getShopRefreshCost,
  purchaseShopProduct,
  refreshShop,
  syncShopForDate,
} from "./shop-service";

const FIXED_NOW = new Date(2026, 6, 17, 12, 0, 0);

function withOffer(save: GameSave, productId: string): GameSave {
  const synced = syncShopForDate(save, FIXED_NOW);
  return {
    ...synced,
    shopState: {
      ...synced.shopState,
      offerIds: Array.from(new Set([...synced.shopState.offerIds, productId])),
    },
  };
}

describe("shop rotation and periods", () => {
  it("composes deterministic seed offers with all four tabs", () => {
    expect(composeShopOfferIds(1_841)).toEqual(composeShopOfferIds(1_841));
    const distinctRotations = new Set(
      Array.from({ length: 20 }, (_, seed) => composeShopOfferIds(seed).join("|")),
    );
    expect(distinctRotations.size).toBeGreaterThan(1);

    const save = syncShopForDate(createInitialSave(FIXED_NOW), FIXED_NOW);
    const offers = getShopOffers(save, FIXED_NOW);
    expect(offers).toHaveLength(6);
    expect(offers.map((product) => product.id)).toContain(SHOP_PRODUCT_IDS.dailyFreeGift);
    expect(new Set(offers.map((product) => product.tab))).toEqual(
      new Set(["featured", "general", "currency", "package"]),
    );
  });

  it("resets daily limits while preserving a weekly purchase in the same week", () => {
    const monday = new Date(2026, 6, 13, 12, 0, 0);
    const tuesday = new Date(2026, 6, 14, 12, 0, 0);
    const base = syncShopForDate(createInitialSave(monday), monday);
    const save: GameSave = {
      ...base,
      shopState: {
        ...base.shopState,
        purchases: {
          ...base.shopState.purchases,
          [SHOP_PRODUCT_IDS.dailyFreeGift]: 1,
          [SHOP_PRODUCT_IDS.premiumRecruitTicket]: 2,
        },
        purchasePeriods: {
          ...base.shopState.purchasePeriods,
          [SHOP_PRODUCT_IDS.dailyFreeGift]: getShopPurchasePeriodKey("daily", monday),
          [SHOP_PRODUCT_IDS.premiumRecruitTicket]: getShopPurchasePeriodKey("weekly", monday),
        },
        refreshCount: 3,
        freeRefreshUsed: true,
      },
    };

    const rolled = syncShopForDate(save, tuesday);
    expect(getLocalDateKey(tuesday)).not.toBe(getLocalDateKey(monday));
    expect(getLocalWeekKey(tuesday)).toBe(getLocalWeekKey(monday));
    expect(getShopPurchaseCount(rolled, SHOP_PRODUCT_IDS.dailyFreeGift, tuesday)).toBe(0);
    expect(getShopPurchaseCount(rolled, SHOP_PRODUCT_IDS.premiumRecruitTicket, tuesday)).toBe(2);
    expect(rolled.shopState.freeRefreshUsed).toBe(false);
    expect(rolled.shopState.refreshCount).toBe(0);
  });

  it("charges free, 2,000, then 3,000 gold for refreshes", () => {
    const save = syncShopForDate(createInitialSave(FIXED_NOW), FIXED_NOW);
    expect(getShopRefreshCost(save)).toBe(0);

    const free = refreshShop(save, FIXED_NOW);
    expect(free.ok).toBe(true);
    if (!free.ok) return;
    expect(free).toMatchObject({ paidGold: 0, free: true });
    expect(free.nextSave.player.gold).toBe(20_000);
    expect(getShopRefreshCost(free.nextSave)).toBe(2_000);

    const firstPaid = refreshShop(free.nextSave, FIXED_NOW);
    expect(firstPaid.ok).toBe(true);
    if (!firstPaid.ok) return;
    expect(firstPaid.paidGold).toBe(2_000);
    expect(firstPaid.nextSave.player.gold).toBe(18_000);
    expect(getShopRefreshCost(firstPaid.nextSave)).toBe(3_000);

    const secondPaid = refreshShop(firstPaid.nextSave, FIXED_NOW);
    expect(secondPaid.ok).toBe(true);
    if (!secondPaid.ok) return;
    expect(secondPaid.paidGold).toBe(3_000);
    expect(secondPaid.nextSave.player.gold).toBe(15_000);
    expect(firstPaid.nextSave.shopState.purchases).toEqual(save.shopState.purchases);
  });
});

describe("shop purchase transactions", () => {
  it("grants the daily gift once and persists its local-day limit", () => {
    const save = syncShopForDate(createInitialSave(FIXED_NOW), FIXED_NOW);
    const first = purchaseShopProduct(save, {
      productId: SHOP_PRODUCT_IDS.dailyFreeGift,
    }, { now: FIXED_NOW });

    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.nextSave.player.gold).toBe(20_500);
    expect(first.nextSave.player.refineStones).toBe(33);
    expect(first.purchaseCount).toBe(1);
    expect(getShopPurchaseCount(
      first.nextSave,
      SHOP_PRODUCT_IDS.dailyFreeGift,
      FIXED_NOW,
    )).toBe(1);

    const second = purchaseShopProduct(first.nextSave, {
      productId: SHOP_PRODUCT_IDS.dailyFreeGift,
    }, { now: FIXED_NOW });
    expect(second).toEqual({ ok: false, reason: "limit-reached" });
  });

  it("blocks an unaffordable purchase without changing the input", () => {
    const base = withOffer(createInitialSave(FIXED_NOW), SHOP_PRODUCT_IDS.refineStone50);
    const save = { ...base, player: { ...base.player, jade: 0 } };
    const result = purchaseShopProduct(save, {
      productId: SHOP_PRODUCT_IDS.refineStone50,
    }, { now: FIXED_NOW });

    expect(result).toMatchObject({
      ok: false,
      reason: "insufficient-currency",
      required: 180,
      available: 0,
      currency: "jade",
    });
    expect(save.player.jade).toBe(0);
    expect(getShopPurchaseCount(save, SHOP_PRODUCT_IDS.refineStone50, FIXED_NOW)).toBe(0);
  });

  it("requires room for the full stamina reward before charging jade", () => {
    const offered = withOffer(
      createInitialSave(FIXED_NOW),
      SHOP_PRODUCT_IDS.stamina30,
    );
    const partialRoom: GameSave = {
      ...offered,
      player: { ...offered.player, stamina: 100 },
    };

    const blocked = purchaseShopProduct(partialRoom, {
      productId: SHOP_PRODUCT_IDS.stamina30,
    }, { now: FIXED_NOW });
    expect(blocked).toEqual({
      ok: false,
      reason: "stamina-capacity",
      required: 30,
      available: 20,
    });
    expect(partialRoom.player.jade).toBe(2_000);
    expect(partialRoom.player.stamina).toBe(100);
    expect(getShopPurchaseCount(
      partialRoom,
      SHOP_PRODUCT_IDS.stamina30,
      FIXED_NOW,
    )).toBe(0);

    const enoughRoom: GameSave = {
      ...offered,
      player: { ...offered.player, stamina: 90 },
    };
    const purchased = purchaseShopProduct(enoughRoom, {
      productId: SHOP_PRODUCT_IDS.stamina30,
    }, { now: FIXED_NOW });
    expect(purchased.ok).toBe(true);
    if (!purchased.ok) return;
    expect(purchased.nextSave.player).toMatchObject({
      stamina: 120,
      jade: 1_940,
    });
  });

  it("opens the random chest into a deterministic advanced-or-higher equipment instance", () => {
    const save = withOffer(createInitialSave(FIXED_NOW), SHOP_PRODUCT_IDS.randomEquipmentChest);
    const first = purchaseShopProduct(save, {
      productId: SHOP_PRODUCT_IDS.randomEquipmentChest,
    }, { now: FIXED_NOW });
    const replay = purchaseShopProduct(save, {
      productId: SHOP_PRODUCT_IDS.randomEquipmentChest,
    }, { now: FIXED_NOW });

    expect(first).toEqual(replay);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.nextSave.player.jade).toBe(1_700);
    expect(first.nextSave.equipment).toHaveLength(save.equipment.length + 1);
    expect(first.grantedEquipmentId).toBeDefined();
    expect(first.grantedEquipmentUid).toBeDefined();
    expect(first.nextSave.items["random-equipment-chest"]).toBeUndefined();
    expect(() => gameSaveSchema.parse(first.nextSave)).not.toThrow();
  });

  it("requires an owned hero and applies selector shards directly", () => {
    const offered = withOffer(createInitialSave(FIXED_NOW), SHOP_PRODUCT_IDS.heroShardSelector);
    const save = {
      ...offered,
      player: { ...offered.player, souls: 200 },
    };
    expect(purchaseShopProduct(save, {
      productId: SHOP_PRODUCT_IDS.heroShardSelector,
    }, { now: FIXED_NOW })).toEqual({
      ok: false,
      reason: "hero-selection-required",
    });

    const result = purchaseShopProduct(save, {
      productId: SHOP_PRODUCT_IDS.heroShardSelector,
      selectedHeroId: HERO_IDS.liuBei,
    }, { now: FIXED_NOW });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result).toMatchObject({
      grantedHeroId: HERO_IDS.liuBei,
      grantedHeroShards: 20,
    });
    expect(result.nextSave.heroes[HERO_IDS.liuBei].shards).toBe(20);
    expect(result.nextSave.items["hero-shard-selector"]).toBeUndefined();
  });

  it("enforces capacity and weekly limits atomically", () => {
    const base = withOffer(createInitialSave(FIXED_NOW), SHOP_PRODUCT_IDS.randomEquipmentChest);
    const full: GameSave = {
      ...base,
      equipment: Array.from({ length: 200 }, (_, index) => ({
        ...base.equipment[0],
        uid: `full-${index}`,
      })),
    };
    const capacity = purchaseShopProduct(full, {
      productId: SHOP_PRODUCT_IDS.randomEquipmentChest,
    }, { now: FIXED_NOW });
    expect(capacity).toMatchObject({ ok: false, reason: "inventory-full" });
    expect(full.player.jade).toBe(2_000);

    const chest = getShopProductById(SHOP_PRODUCT_IDS.randomEquipmentChest);
    expect(chest).toBeDefined();
    if (chest === undefined) return;
    const atLimit: GameSave = {
      ...base,
      shopState: {
        ...base.shopState,
        purchases: {
          ...base.shopState.purchases,
          [chest.id]: chest.purchaseLimit,
        },
        purchasePeriods: {
          ...base.shopState.purchasePeriods,
          [chest.id]: getShopPurchasePeriodKey(chest.limitPeriod, FIXED_NOW),
        },
      },
    };
    const limit = purchaseShopProduct(atLimit, {
      productId: chest.id,
    }, { now: FIXED_NOW });
    expect(limit).toEqual({ ok: false, reason: "limit-reached" });
  });
});
