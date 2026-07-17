import type { ShopProductDefinition } from "@/types";

export const SHOP_PRODUCT_IDS = {
  dailyFreeGift: "daily-free-gift",
  heroExpBook10: "hero-exp-book-10",
  refineStone50: "refine-stone-50",
  stamina30: "stamina-30",
  premiumRecruitTicket: "premium-recruit-ticket",
  randomEquipmentChest: "random-equipment-chest",
  heroShardSelector: "hero-shard-selector",
  goldBundle: "gold-bundle",
} as const;

export const SHOP_FIXED_OFFER_IDS = [SHOP_PRODUCT_IDS.dailyFreeGift] as const;

export const SHOP_OFFER_SLOTS = {
  featured: 3,
  general: 1,
  currency: 1,
  package: 1,
} as const;

export const SHOP_PRODUCTS = [
  {
    id: SHOP_PRODUCT_IDS.dailyFreeGift,
    tab: "featured",
    name: "일일 무료 선물",
    description: "매일 한 번 받을 수 있는 작은 군량입니다.",
    price: { currency: "gold", amount: 0 },
    rewards: [
      { kind: "currency", currency: "gold", amount: 500 },
      { kind: "currency", currency: "refineStones", amount: 3 },
    ],
    purchaseLimit: 1,
    limitPeriod: "daily",
    badge: "free",
    iconAsset: "/assets/icons/shop/daily-gift.png",
  },
  {
    id: SHOP_PRODUCT_IDS.heroExpBook10,
    tab: "general",
    name: "영웅 경험서 10개",
    description: "장수 성장에 사용하는 초급 경험서입니다.",
    price: { currency: "gold", amount: 2_000 },
    rewards: [{ kind: "item", itemId: "hero-exp-book", amount: 10 }],
    purchaseLimit: 5,
    limitPeriod: "daily",
    iconAsset: "/assets/icons/shop/hero-exp-book.png",
  },
  {
    id: SHOP_PRODUCT_IDS.refineStone50,
    tab: "general",
    name: "정련석 50개",
    description: "무구 강화에 필요한 정련석 묶음입니다.",
    price: { currency: "jade", amount: 180 },
    rewards: [{ kind: "currency", currency: "refineStones", amount: 50 }],
    purchaseLimit: 3,
    limitPeriod: "daily",
    badge: "popular",
    iconAsset: "/assets/icons/shop/refine-stone.png",
  },
  {
    id: SHOP_PRODUCT_IDS.stamina30,
    tab: "currency",
    name: "군량 30",
    description: "체력을 즉시 30 회복합니다.",
    price: { currency: "jade", amount: 60 },
    rewards: [{ kind: "currency", currency: "stamina", amount: 30 }],
    purchaseLimit: 5,
    limitPeriod: "daily",
    iconAsset: "/assets/icons/shop/stamina.png",
  },
  {
    id: SHOP_PRODUCT_IDS.premiumRecruitTicket,
    tab: "featured",
    name: "고급 등용권 1장",
    description: "선술집에서 1회 등용할 수 있습니다.",
    price: { currency: "jade", amount: 180 },
    rewards: [{ kind: "currency", currency: "recruitmentTickets", amount: 1 }],
    purchaseLimit: 3,
    limitPeriod: "weekly",
    badge: "discount",
    iconAsset: "/assets/icons/shop/recruitment-ticket.png",
  },
  {
    id: SHOP_PRODUCT_IDS.randomEquipmentChest,
    tab: "featured",
    name: "무구 무작위 상자",
    description: "고급 이상 무구 하나를 획득합니다.",
    price: { currency: "jade", amount: 300 },
    rewards: [{ kind: "item", itemId: "random-equipment-chest", amount: 1 }],
    purchaseLimit: 2,
    limitPeriod: "weekly",
    badge: "limited",
    iconAsset: "/assets/icons/shop/equipment-chest.png",
  },
  {
    id: SHOP_PRODUCT_IDS.heroShardSelector,
    tab: "package",
    name: "장수 조각 선택 상자",
    description: "보유 장수 중 하나의 조각 20개를 선택합니다.",
    price: { currency: "souls", amount: 160 },
    rewards: [{ kind: "item", itemId: "hero-shard-selector", amount: 1 }],
    purchaseLimit: 1,
    limitPeriod: "weekly",
    badge: "limited",
    iconAsset: "/assets/icons/shop/hero-shard-chest.png",
  },
  {
    id: SHOP_PRODUCT_IDS.goldBundle,
    tab: "package",
    name: "금화 꾸러미",
    description: "원정 준비에 충분한 금화를 획득합니다.",
    price: { currency: "jade", amount: 400 },
    rewards: [{ kind: "currency", currency: "gold", amount: 25_000 }],
    purchaseLimit: 3,
    limitPeriod: "weekly",
    badge: "popular",
    iconAsset: "/assets/icons/shop/gold-bundle.png",
  },
] as const satisfies readonly ShopProductDefinition[];

export const SHOP_PRODUCT_BY_ID = Object.fromEntries(
  SHOP_PRODUCTS.map((product) => [product.id, product]),
) as Readonly<Record<string, (typeof SHOP_PRODUCTS)[number]>>;

export function getShopProductById(id: string): ShopProductDefinition | undefined {
  return SHOP_PRODUCT_BY_ID[id];
}
