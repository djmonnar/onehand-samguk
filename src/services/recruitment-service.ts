import { getBannerById } from "@/data/banners";
import { ECONOMY } from "@/data/economy";
import { EQUIPMENT, getEquipmentById } from "@/data/equipment";
import { HEROES, getHeroById } from "@/data/heroes";
import { SeededRng, deriveSeed, type RandomSource } from "@/game/rng";
import { spend } from "@/services/economy-service";
import type {
  BannerDefinition,
  BannerPityState,
  GameSave,
  OwnedEquipment,
  OwnedHero,
  Rarity,
  RarityRates,
  RecruitmentHistoryEntry,
} from "@/types";

export type RecruitmentCount = 1 | 10;
export type RecruitmentPayment = "tickets" | "jade";
export type RecruitmentResultKind = "hero" | "equipment";

export type RecruitmentFailureReason =
  | "unknown-banner"
  | "invalid-count"
  | "insufficient-tickets"
  | "insufficient-jade"
  | "inventory-full"
  | "invalid-pool";

export interface RecruitmentRequest {
  bannerId: string;
  count: RecruitmentCount;
  payment: RecruitmentPayment;
}

export interface RecruitmentOptions {
  now?: Date;
  seed?: number;
  inventoryCapacity?: number;
}

export interface RecruitmentPaymentQuote {
  payment: RecruitmentPayment;
  currency: "recruitmentTickets" | "jade";
  cost: number;
  balance: number;
  available: boolean;
}

export type RecruitmentTransaction =
  | {
      ok: true;
      nextSave: GameSave;
      results: RecruitmentHistoryEntry[];
      payment: RecruitmentPaymentQuote;
      pity: BannerPityState;
    }
  | {
      ok: false;
      reason: RecruitmentFailureReason;
      required?: number;
      available?: number;
    };

const RARITY_ORDER: readonly Rarity[] = [
  "legendary",
  "epic",
  "rare",
  "advanced",
  "common",
];

const RARE_OR_HIGHER = new Set<Rarity>(["rare", "epic", "legendary"]);

const DUPLICATE_HERO_SHARDS: Readonly<Record<Rarity, number>> = {
  common: 5,
  advanced: 10,
  rare: 20,
  epic: 40,
  legendary: 80,
};

export function getDuplicateHeroShardAmount(rarity: Rarity): number {
  return DUPLICATE_HERO_SHARDS[rarity];
}

interface PlannedDraw {
  id: string;
  ordinal: number;
  kind: RecruitmentResultKind;
  definitionId: string;
  rarity: Rarity;
  isFeatured: boolean;
  guarantee: RecruitmentHistoryEntry["guarantee"];
}

interface PlannedRecruitment {
  draws: PlannedDraw[];
  pity: BannerPityState;
}

class RecruitmentPoolError extends Error {}

function assertRates(rates: RarityRates): void {
  const values = RARITY_ORDER.map((rarity) => rates[rarity]);
  if (values.some((rate) => !Number.isFinite(rate) || rate < 0)) {
    throw new RangeError("Recruitment rates must be finite and non-negative");
  }
  const total = values.reduce((sum, rate) => sum + rate, 0);
  if (Math.abs(total - 1) > 1e-9) {
    throw new RangeError("Recruitment rates must sum to 1");
  }
}

export function sampleRarityFromRates(
  rates: RarityRates,
  rng: RandomSource,
  minimum: "none" | "rare" = "none",
): Rarity {
  assertRates(rates);
  const allowed = minimum === "rare"
    ? RARITY_ORDER.filter((rarity) => RARE_OR_HIGHER.has(rarity))
    : RARITY_ORDER;
  const total = allowed.reduce((sum, rarity) => sum + rates[rarity], 0);
  if (total <= 0) {
    throw new RangeError("Recruitment rates contain no eligible rarity");
  }

  const roll = rng.next() * total;
  let cumulative = 0;
  for (const rarity of allowed) {
    cumulative += rates[rarity];
    if (roll < cumulative) {
      return rarity;
    }
  }
  return allowed[allowed.length - 1];
}

export function sampleRecruitmentKind(
  banner: BannerDefinition,
  rng: RandomSource,
): RecruitmentResultKind {
  if (banner.type === "hero") {
    return "hero";
  }
  if (banner.type === "equipment") {
    return "equipment";
  }
  return rng.chance(banner.heroResultRate ?? 0.4) ? "hero" : "equipment";
}

function ratesForKind(
  banner: BannerDefinition,
  kind: RecruitmentResultKind,
): RarityRates {
  if (kind === "hero") {
    return banner.heroRarityRates ?? banner.rarityRates;
  }
  return banner.equipmentRarityRates ?? banner.rarityRates;
}

export function getRecruitmentPoolIds(
  save: Readonly<GameSave>,
  kind: RecruitmentResultKind,
  rarity: Rarity,
): string[] {
  if (kind === "equipment") {
    return EQUIPMENT.filter((definition) => definition.rarity === rarity).map(
      (definition) => definition.id,
    );
  }

  const explicitlyUnlocked = new Set(save.tavernPoolHeroIds);
  return HEROES.filter((definition) =>
    definition.rarity === rarity &&
    (!("tavernUnlockChapterId" in definition) || explicitlyUnlocked.has(definition.id)))
    .map((definition) => definition.id);
}

function featuredIdsForKind(
  banner: BannerDefinition,
  kind: RecruitmentResultKind,
): readonly string[] {
  return kind === "hero" ? banner.featuredHeroIds : banner.featuredEquipmentIds;
}

function pick<T>(values: readonly T[], rng: RandomSource): T {
  if (values.length === 0) {
    throw new RecruitmentPoolError("Cannot select from an empty recruitment pool");
  }
  return values[rng.int(0, values.length - 1)];
}

function chooseCandidate(
  save: Readonly<GameSave>,
  banner: BannerDefinition,
  kind: RecruitmentResultKind,
  rarity: Rarity,
  rng: RandomSource,
  forceFeatured: boolean,
): { definitionId: string; isFeatured: boolean; missedFeatured: boolean } {
  const candidates = getRecruitmentPoolIds(save, kind, rarity);
  if (candidates.length === 0) {
    throw new RecruitmentPoolError(`No ${kind} candidate exists for ${rarity}`);
  }

  if (rarity !== "legendary") {
    return {
      definitionId: pick(candidates, rng),
      isFeatured: false,
      missedFeatured: false,
    };
  }

  const featuredSet = new Set(featuredIdsForKind(banner, kind));
  const featured = candidates.filter((id) => featuredSet.has(id));
  const standard = candidates.filter((id) => !featuredSet.has(id));
  if (featured.length === 0) {
    throw new RecruitmentPoolError(`Banner ${banner.id} has no eligible featured ${kind}`);
  }

  const chooseFeatured = forceFeatured || standard.length === 0 || rng.chance(0.5);
  return chooseFeatured
    ? {
        definitionId: pick(featured, rng),
        isFeatured: true,
        missedFeatured: false,
      }
    : {
        definitionId: pick(standard, rng),
        isFeatured: false,
        missedFeatured: true,
      };
}

function defaultPity(): BannerPityState {
  return {
    drawsSinceLegendary: 0,
    drawsSinceRare: 0,
    featuredGuaranteed: false,
    totalDraws: 0,
  };
}

function planRecruitment(
  save: Readonly<GameSave>,
  banner: BannerDefinition,
  count: RecruitmentCount,
  baseSeed: number,
): PlannedRecruitment {
  let pity = { ...(save.bannerPity[banner.id] ?? defaultPity()) };
  const draws: PlannedDraw[] = [];

  for (let index = 0; index < count; index += 1) {
    const ordinal = pity.totalDraws + 1;
    const rng = new SeededRng(deriveSeed(baseSeed, `${banner.id}:${ordinal}`));
    const kind = sampleRecruitmentKind(banner, rng);
    const legendaryGuaranteed = pity.drawsSinceLegendary >= banner.pityLimit - 1;
    const rareGuaranteed = !legendaryGuaranteed &&
      pity.drawsSinceRare >= banner.rareGuaranteeLimit - 1;
    const rarity = legendaryGuaranteed
      ? "legendary"
      : sampleRarityFromRates(
          ratesForKind(banner, kind),
          rng,
          rareGuaranteed ? "rare" : "none",
        );
    const featuredGuaranteed = rarity === "legendary" && pity.featuredGuaranteed;
    const selected = chooseCandidate(
      save,
      banner,
      kind,
      rarity,
      rng,
      featuredGuaranteed,
    );

    let guarantee: RecruitmentHistoryEntry["guarantee"] = "none";
    if (featuredGuaranteed) {
      guarantee = "featured";
    } else if (legendaryGuaranteed) {
      guarantee = "legendary";
    } else if (rareGuaranteed) {
      guarantee = "rare";
    }

    draws.push({
      id: `recruit-${banner.id}-${ordinal}`,
      ordinal,
      kind,
      definitionId: selected.definitionId,
      rarity,
      isFeatured: selected.isFeatured,
      guarantee,
    });

    pity = {
      totalDraws: ordinal,
      drawsSinceLegendary: rarity === "legendary"
        ? 0
        : pity.drawsSinceLegendary + 1,
      drawsSinceRare: RARE_OR_HIGHER.has(rarity) ? 0 : pity.drawsSinceRare + 1,
      featuredGuaranteed: rarity === "legendary"
        ? selected.missedFeatured
        : pity.featuredGuaranteed,
    };
  }

  return { draws, pity };
}

function paymentCost(
  banner: BannerDefinition,
  count: RecruitmentCount,
  payment: RecruitmentPayment,
): number {
  if (payment === "tickets") {
    return count;
  }
  return count === 1 ? banner.costSingle : banner.costTen;
}

export function getRecruitmentPaymentOptions(
  save: Readonly<GameSave>,
  bannerId: string,
  count: RecruitmentCount,
): RecruitmentPaymentQuote[] {
  const banner = getBannerById(bannerId);
  if (banner === undefined) {
    return [];
  }
  const ticketCost = paymentCost(banner, count, "tickets");
  const jadeCost = paymentCost(banner, count, "jade");
  return [
    {
      payment: "tickets",
      currency: "recruitmentTickets",
      cost: ticketCost,
      balance: save.player.recruitmentTickets,
      available: save.player.recruitmentTickets >= ticketCost,
    },
    {
      payment: "jade",
      currency: "jade",
      cost: jadeCost,
      balance: save.player.jade,
      available: save.player.jade >= jadeCost,
    },
  ];
}

function uniqueEquipmentUid(
  bannerId: string,
  ordinal: number,
  occupied: Set<string>,
): string {
  const base = `tavern-${bannerId}-${ordinal}`;
  let uid = base;
  let suffix = 2;
  while (occupied.has(uid)) {
    uid = `${base}-${suffix}`;
    suffix += 1;
  }
  occupied.add(uid);
  return uid;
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

export function executeRecruitment(
  save: Readonly<GameSave>,
  request: RecruitmentRequest,
  options: RecruitmentOptions = {},
): RecruitmentTransaction {
  const banner = getBannerById(request.bannerId);
  if (banner === undefined) {
    return { ok: false, reason: "unknown-banner" };
  }
  if (request.count !== 1 && request.count !== 10) {
    return { ok: false, reason: "invalid-count" };
  }

  const payment = getRecruitmentPaymentOptions(save, banner.id, request.count)
    .find((quote) => quote.payment === request.payment);
  if (payment === undefined || !payment.available) {
    return {
      ok: false,
      reason: request.payment === "tickets"
        ? "insufficient-tickets"
        : "insufficient-jade",
      required: payment?.cost,
      available: payment?.balance,
    };
  }

  let planned: PlannedRecruitment;
  try {
    planned = planRecruitment(
      save,
      banner,
      request.count,
      options.seed ?? save.debugRngSeed ?? save.tavernState.baseSeed,
    );
  } catch (error) {
    if (error instanceof RecruitmentPoolError || error instanceof RangeError) {
      return { ok: false, reason: "invalid-pool" };
    }
    throw error;
  }

  const equipmentDraws = planned.draws.filter((draw) => draw.kind === "equipment").length;
  const inventoryCapacity = options.inventoryCapacity ?? ECONOMY.inventoryCapacity;
  if (save.equipment.length + equipmentDraws > inventoryCapacity) {
    return {
      ok: false,
      reason: "inventory-full",
      required: equipmentDraws,
      available: Math.max(0, inventoryCapacity - save.equipment.length),
    };
  }

  const player = spend(save.player, {
    currency: payment.currency,
    amount: payment.cost,
  });
  if (player === null) {
    return {
      ok: false,
      reason: request.payment === "tickets"
        ? "insufficient-tickets"
        : "insufficient-jade",
      required: payment.cost,
      available: payment.balance,
    };
  }

  const obtainedAt = (options.now ?? new Date()).toISOString();
  const heroes = { ...save.heroes };
  const equipment = [...save.equipment];
  const unlockedHeroIds = new Set(save.unlockedHeroIds);
  const occupiedUids = new Set(equipment.map((item) => item.uid));
  const results: RecruitmentHistoryEntry[] = [];

  for (const draw of planned.draws) {
    if (draw.kind === "hero") {
      const definition = getHeroById(draw.definitionId);
      if (definition === undefined) {
        return { ok: false, reason: "invalid-pool" };
      }
      const owned = heroes[definition.id];
      const convertedShards = owned === undefined
        ? 0
        : getDuplicateHeroShardAmount(definition.rarity);
      if (owned === undefined) {
        heroes[definition.id] = createOwnedHero(definition.id, obtainedAt);
        unlockedHeroIds.add(definition.id);
      } else {
        heroes[definition.id] = {
          ...owned,
          shards: owned.shards + convertedShards,
        };
      }
      results.push({
        id: draw.id,
        bannerId: banner.id,
        obtainedAt,
        kind: "hero",
        definitionId: definition.id,
        rarity: definition.rarity,
        isNew: owned === undefined,
        isFeatured: draw.isFeatured,
        convertedShards,
        guarantee: draw.guarantee,
      });
      continue;
    }

    const definition = getEquipmentById(draw.definitionId);
    if (definition === undefined) {
      return { ok: false, reason: "invalid-pool" };
    }
    const isNew = !equipment.some((item) => item.equipmentId === definition.id);
    const uid = uniqueEquipmentUid(banner.id, draw.ordinal, occupiedUids);
    equipment.push({
      uid,
      equipmentId: definition.id,
      level: 1,
      stars: 1,
      locked: false,
      obtainedAt,
    } satisfies OwnedEquipment);
    results.push({
      id: draw.id,
      bannerId: banner.id,
      obtainedAt,
      kind: "equipment",
      definitionId: definition.id,
      rarity: definition.rarity,
      isNew,
      isFeatured: draw.isFeatured,
      convertedShards: 0,
      equipmentUid: uid,
      guarantee: draw.guarantee,
    });
  }

  const history = [...save.tavernState.history, ...results].slice(-100);
  const nextSave: GameSave = {
    ...save,
    player,
    heroes,
    equipment,
    unlockedHeroIds: [...unlockedHeroIds],
    bannerPity: {
      ...save.bannerPity,
      [banner.id]: planned.pity,
    },
    tavernState: {
      ...save.tavernState,
      history,
    },
  };

  return {
    ok: true,
    nextSave,
    results,
    payment,
    pity: planned.pity,
  };
}
