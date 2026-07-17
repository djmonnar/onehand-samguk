import type { SeededRng } from "@/game/rng";
import type { DamageType } from "@/types";
import type {
  BattleEventPayload,
  BattleState,
  BattleTeam,
  SquadState,
  SquadStatusEffectKind,
} from "../contracts";

export interface DamageOptions {
  damageType: DamageType;
  skillMultiplier: number;
  skillPowerMultiplier?: number;
  outgoingMultiplier?: number;
  skillId?: string;
  allowDefeatedSource?: boolean;
}

export interface StatusOptions {
  stackKey: string;
  kind: SquadStatusEffectKind;
  multiplier: number;
  sourceId: string;
  durationMs: number;
}

export type EnergyChangeReason =
  | "basic_attack"
  | "damage_taken"
  | "skill_cast";

export interface BattleSystemContext {
  state: BattleState;
  rng: SeededRng;
  orderedLivingSquads: (team?: BattleTeam) => SquadState[];
  emit: (payload: BattleEventPayload) => void;
  attackPower: (squad: SquadState) => number;
  dealDamage: (
    source: SquadState,
    target: SquadState,
    options: DamageOptions,
  ) => number;
  changeEnergy: (
    squad: SquadState,
    value: number,
    reason: EnergyChangeReason,
  ) => void;
  applyStatus: (target: SquadState, options: StatusOptions) => void;
  applyStun: (
    target: SquadState,
    sourceId: string,
    durationMs: number,
  ) => void;
  isStunned: (squad: SquadState) => boolean;
}
