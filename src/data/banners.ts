import type { BannerDefinition } from "@/types";
import { EQUIPMENT_IDS } from "./equipment";
import { HERO_IDS } from "./heroes";

export const HERO_RECRUITMENT_RATES = {
  common: 0,
  advanced: 0.5,
  rare: 0.35,
  epic: 0.12,
  legendary: 0.03,
} as const;

export const EQUIPMENT_RECRUITMENT_RATES = {
  common: 0,
  advanced: 0.5,
  rare: 0.32,
  epic: 0.14,
  legendary: 0.04,
} as const;

export const BANNERS = [
  {
    id: "hero-recruitment",
    type: "hero",
    title: "영걸 등용",
    subtitle: "난세를 밝힐 장수를 맞이하십시오",
    costSingle: 200,
    costTen: 1_800,
    pityLimit: 30,
    rareGuaranteeLimit: 10,
    featuredHeroIds: [HERO_IDS.zhaoYun],
    featuredEquipmentIds: [],
    rarityRates: HERO_RECRUITMENT_RATES,
    heroRarityRates: HERO_RECRUITMENT_RATES,
    artworkAsset: "/assets/backgrounds/tavern-hero.webp",
  },
  {
    id: "equipment-recruitment",
    type: "equipment",
    title: "신병이기",
    subtitle: "영웅의 손에 걸맞은 무구를 찾으십시오",
    costSingle: 200,
    costTen: 1_800,
    pityLimit: 30,
    rareGuaranteeLimit: 10,
    featuredHeroIds: [],
    featuredEquipmentIds: [EQUIPMENT_IDS.greenDragonBlade],
    rarityRates: EQUIPMENT_RECRUITMENT_RATES,
    equipmentRarityRates: EQUIPMENT_RECRUITMENT_RATES,
    artworkAsset: "/assets/backgrounds/tavern-equipment.webp",
  },
  {
    id: "mixed-recruitment",
    type: "mixed",
    title: "천하 인연",
    subtitle: "장수와 무구의 인연을 한 자리에서 만나십시오",
    costSingle: 200,
    costTen: 1_800,
    pityLimit: 30,
    rareGuaranteeLimit: 10,
    featuredHeroIds: [HERO_IDS.zhaoYun],
    featuredEquipmentIds: [EQUIPMENT_IDS.greenDragonBlade],
    rarityRates: HERO_RECRUITMENT_RATES,
    heroRarityRates: HERO_RECRUITMENT_RATES,
    equipmentRarityRates: EQUIPMENT_RECRUITMENT_RATES,
    heroResultRate: 0.4,
    artworkAsset: "/assets/backgrounds/tavern-mixed.webp",
  },
] as const satisfies readonly BannerDefinition[];

export const BANNER_BY_ID = Object.fromEntries(
  BANNERS.map((banner) => [banner.id, banner]),
) as Readonly<Record<string, (typeof BANNERS)[number]>>;

export function getBannerById(id: string): BannerDefinition | undefined {
  return BANNER_BY_ID[id];
}
