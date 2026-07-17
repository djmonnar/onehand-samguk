import type { Lane } from "@/types";
import type { BossPatternId } from "./contracts";

export const BATTLE_TICK_MS = 50;
export const BATTLE_LOGICAL_WIDTH = 360;
export const BATTLE_LOGICAL_HEIGHT = 640;

export const LANE_ORDER = ["left", "center", "right"] as const satisfies readonly Lane[];
export const LANE_X: Readonly<Record<Lane, number>> = {
  left: 60,
  center: 180,
  right: 300,
};

export const ALLY_START_Y = 468;
export const ENEMY_START_Y = 172;
export const BATTLEFIELD_MIN_Y = 96;
export const BATTLEFIELD_MAX_Y = 500;

export const ENERGY_MAX = 100;
export const ENERGY_PER_BASIC_ATTACK = 8;
export const ENERGY_PER_DAMAGE_THRESHOLD = 4;
export const DAMAGE_ENERGY_THRESHOLD = 0.05;

export const MAX_SQUADS_PER_TEAM_LANE = 2;
export const RELOCATION_DURATION_MS = 2_500;
export const STARTING_COMMAND_POINTS = 2;

export const ASSAULT_DURATION_MS = 5_000;
export const ASSAULT_ATTACK_MULTIPLIER = 1.15;
export const ASSAULT_MOVE_SPEED_MULTIPLIER = 1.25;
export const DEFEND_DURATION_MS = 4_000;
export const DEFEND_DAMAGE_TAKEN_MULTIPLIER = 0.65;

export const BOSS_INITIAL_CAST_DELAY_MS = 5_000;
export const BOSS_PATTERN_GAP_MS = 6_000;
export const BOSS_PATTERN_SEQUENCE = [
  "yellow-sky-lightning",
  "yellow-turban-fanaticism",
] as const satisfies readonly BossPatternId[];

export const LIGHTNING_TELEGRAPH_MS = 2_500;
export const LIGHTNING_DAMAGE_MULTIPLIER = 2.3;
export const LIGHTNING_STUN_MS = 1_000;

export const FANATICISM_CAST_MS = 2_000;
export const FANATICISM_DURATION_MS = 8_000;
export const FANATICISM_ATTACK_SPEED_MULTIPLIER = 1.2;

export const DAMAGE_VARIANCE_MIN = 0.95;
export const DAMAGE_VARIANCE_MAX = 1.05;
export const TROOP_ADVANTAGE_DAMAGE_MULTIPLIER = 1.25;
export const TROOP_DISADVANTAGE_DAMAGE_MULTIPLIER = 0.85;

export const DEFAULT_BATTLE_SEED = 0x1a2b3c4d;

export function areAdjacentLanes(from: Lane, to: Lane): boolean {
  return Math.abs(LANE_ORDER.indexOf(from) - LANE_ORDER.indexOf(to)) === 1;
}

export function adjacentLanes(lane: Lane): readonly Lane[] {
  const index = LANE_ORDER.indexOf(lane);
  return LANE_ORDER.filter((_, candidateIndex) =>
    Math.abs(candidateIndex - index) === 1,
  );
}
