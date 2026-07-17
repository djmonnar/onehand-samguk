import { getEquipmentById } from "@/data/equipment";
import { ECONOMY } from "@/data/economy";
import { getHeroById } from "@/data/heroes";
import type {
  CurrencyId,
  GameSave,
  OwnedEquipment,
  OwnedHero,
  PlayerState,
  Rarity,
  Reward,
} from "@/types";

export interface CurrencyAmount {
  currency: CurrencyId;
  amount: number;
}

export interface StaminaRecoveryResult {
  player: PlayerState;
  recovered: number;
  changed: boolean;
}

const DUPLICATE_HERO_SHARDS: Readonly<Record<Rarity, number>> = {
  common: 5,
  advanced: 10,
  rare: 20,
  epic: 40,
  legendary: 80,
};

function assertAmount(amount: number): void {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new RangeError("Economy amounts must be non-negative safe integers");
  }
}

function currencyBalance(player: Readonly<PlayerState>, currency: CurrencyId): number {
  return currency === "playerExp" ? player.exp : player[currency];
}

function withCurrencyBalance(
  player: Readonly<PlayerState>,
  currency: CurrencyId,
  balance: number,
): PlayerState {
  if (!Number.isSafeInteger(balance) || balance < 0) {
    throw new RangeError("Currency balances must be non-negative safe integers");
  }

  if (currency === "playerExp") {
    return { ...player, exp: balance };
  }

  return { ...player, [currency]: balance };
}

export function canSpend(
  player: Readonly<PlayerState>,
  cost: Readonly<CurrencyAmount>,
): boolean {
  assertAmount(cost.amount);
  return currencyBalance(player, cost.currency) >= cost.amount;
}

export function spend(
  player: Readonly<PlayerState>,
  cost: Readonly<CurrencyAmount>,
): PlayerState | null {
  if (!canSpend(player, cost)) {
    return null;
  }

  return withCurrencyBalance(
    player,
    cost.currency,
    currencyBalance(player, cost.currency) - cost.amount,
  );
}

export function grant(
  player: Readonly<PlayerState>,
  income: Readonly<CurrencyAmount>,
): PlayerState {
  assertAmount(income.amount);
  const current = currencyBalance(player, income.currency);
  const unclamped = current + income.amount;
  if (!Number.isSafeInteger(unclamped)) {
    throw new RangeError("Currency balance exceeds the safe integer range");
  }

  const balance = income.currency === "stamina"
    ? Math.min(player.maxStamina, unclamped)
    : unclamped;
  return withCurrencyBalance(player, income.currency, balance);
}

/**
 * Applies whole offline-regeneration intervals while preserving an unfinished
 * interval. Time is reset once stamina is full so elapsed time cannot be banked.
 */
export function recoverStamina(
  player: Readonly<PlayerState>,
  now = new Date(),
): StaminaRecoveryResult {
  const nowMs = now.getTime();
  const lastStaminaMs = Date.parse(player.lastStaminaAt);
  if (
    !Number.isFinite(nowMs) ||
    !Number.isFinite(lastStaminaMs) ||
    lastStaminaMs > nowMs
  ) {
    return { player: { ...player }, recovered: 0, changed: false };
  }

  const elapsedMs = nowMs - lastStaminaMs;
  const elapsedIntervals = Math.floor(
    elapsedMs / ECONOMY.staminaRegenIntervalMs,
  );
  if (elapsedIntervals <= 0) {
    return { player: { ...player }, recovered: 0, changed: false };
  }

  if (player.stamina >= player.maxStamina) {
    return {
      player: { ...player, stamina: player.maxStamina },
      recovered: 0,
      changed: false,
    };
  }

  const recovered = Math.min(
    elapsedIntervals,
    player.maxStamina - player.stamina,
  );
  const reachedMaximum = player.stamina + recovered >= player.maxStamina;
  const nextLastStaminaAt = reachedMaximum
    ? now.toISOString()
    : new Date(
        lastStaminaMs + elapsedIntervals * ECONOMY.staminaRegenIntervalMs,
      ).toISOString();

  return {
    player: {
      ...player,
      stamina: player.stamina + recovered,
      lastStaminaAt: nextLastStaminaAt,
    },
    recovered,
    changed: true,
  };
}

function createRewardHero(heroId: string, obtainedAt: string): OwnedHero {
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

function nextEquipmentUid(
  equipmentId: string,
  occupiedUids: ReadonlySet<string>,
): string {
  let ordinal = 1;
  let candidate = `reward-${equipmentId}-${ordinal}`;
  while (occupiedUids.has(candidate)) {
    ordinal += 1;
    candidate = `reward-${equipmentId}-${ordinal}`;
  }
  return candidate;
}

/**
 * Applies configured rewards without mutating the input save. Time and UID generation
 * are derived from the save itself so replaying the same input is deterministic.
 */
export function applyRewards(
  save: Readonly<GameSave>,
  rewards: readonly Reward[],
): GameSave {
  let player = { ...save.player };
  const items = { ...save.items };
  const heroes = { ...save.heroes };
  const equipment = [...save.equipment];
  const unlockedHeroIds = new Set(save.unlockedHeroIds);
  const occupiedEquipmentUids = new Set(equipment.map((item) => item.uid));

  for (const reward of rewards) {
    assertAmount(reward.amount);
    if (reward.amount === 0) {
      continue;
    }

    if (reward.kind === "currency") {
      player = grant(player, reward);
      continue;
    }

    if (reward.kind === "item") {
      const current = items[reward.itemId] ?? 0;
      const next = current + reward.amount;
      if (!Number.isSafeInteger(next)) {
        throw new RangeError("Item balance exceeds the safe integer range");
      }
      items[reward.itemId] = next;
      continue;
    }

    if (reward.kind === "hero") {
      const definition = getHeroById(reward.heroId);
      if (definition === undefined) {
        throw new RangeError(`Unknown hero reward: ${reward.heroId}`);
      }

      for (let copy = 0; copy < reward.amount; copy += 1) {
        const owned = heroes[reward.heroId];
        if (owned === undefined) {
          heroes[reward.heroId] = createRewardHero(reward.heroId, save.lastSavedAt);
          unlockedHeroIds.add(reward.heroId);
        } else {
          heroes[reward.heroId] = {
            ...owned,
            shards: owned.shards + DUPLICATE_HERO_SHARDS[definition.rarity],
          };
        }
      }
      continue;
    }

    const definition = getEquipmentById(reward.equipmentId);
    if (definition === undefined) {
      throw new RangeError(`Unknown equipment reward: ${reward.equipmentId}`);
    }
    for (let copy = 0; copy < reward.amount; copy += 1) {
      const uid = nextEquipmentUid(reward.equipmentId, occupiedEquipmentUids);
      occupiedEquipmentUids.add(uid);
      equipment.push({
        uid,
        equipmentId: reward.equipmentId,
        level: 1,
        stars: 1,
        locked: false,
        obtainedAt: save.lastSavedAt,
      } satisfies OwnedEquipment);
    }
  }

  return {
    ...save,
    player,
    items,
    heroes,
    equipment,
    unlockedHeroIds: [...unlockedHeroIds],
  };
}
