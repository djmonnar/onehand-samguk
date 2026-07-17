import type { PlayerState } from "@/types";

export const ECONOMY = {
  expeditionStaminaCost: 10,
  staminaRegenIntervalMs: 5 * 60 * 1_000,
  recruitmentSingleCost: 200,
  recruitmentTenCost: 1_800,
  inventoryCapacity: 200,
  shopRefreshBaseGoldCost: 2_000,
  shopRefreshGoldStep: 1_000,
} as const;

export function createInitialPlayer(now = new Date()): PlayerState {
  return {
    nickname: "주공",
    level: 1,
    exp: 0,
    gold: 20_000,
    jade: 2_000,
    stamina: 120,
    maxStamina: 120,
    recruitmentTickets: 3,
    souls: 0,
    refineStones: 30,
    lastStaminaAt: now.toISOString(),
  };
}
