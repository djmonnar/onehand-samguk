import type {
  BattleStats,
  DamageType,
  EffectDefinition,
  Lane,
  StageType,
  TroopType,
} from "@/types";

export type BattleTeam = "ally" | "enemy";
export type BattleSpeed = 1 | 2;
export type BattleStatus =
  | "running"
  | "paused"
  | "victory"
  | "defeat"
  | "abandoned";
export type BattleOutcome = "victory" | "defeat";
export type BattleEndReason =
  | "enemy_eliminated"
  | "boss_defeated"
  | "allies_eliminated"
  | "timeout"
  | "abandoned"
  | "debug";
export type BattleOrder = "assault" | "defend" | "emergency_support";
export type SquadAction =
  | "idle"
  | "moving"
  | "relocating"
  | "attacking"
  | "casting"
  | "stunned"
  | "defeated";
export type RelocationKind = "manual" | "auto" | "emergency";
export type BossPatternId =
  | "yellow-sky-lightning"
  | "yellow-turban-fanaticism";

export interface BattlePosition {
  x: number;
  y: number;
}

export interface SquadBlueprint {
  id: string;
  name: string;
  team: BattleTeam;
  lane: Lane;
  troopType: TroopType;
  stats: BattleStats;
  heroId?: string;
  activeSkillId?: string;
  activeSkillLevel?: number;
  equipmentEffects?: EffectDefinition[];
  isElite?: boolean;
  isBoss?: boolean;
}

export interface BattleSetup {
  stageId: string;
  stageType: StageType;
  timeLimitMs: number;
  seed: number;
  autoSkill: boolean;
  debug: boolean;
  activeBoonIds?: string[];
  allies: SquadBlueprint[];
  enemies: SquadBlueprint[];
  bossSquadId?: string;
}

export type SquadStatusEffectKind =
  | "attack_multiplier"
  | "move_speed_multiplier"
  | "attack_speed_multiplier"
  | "stun";

export interface SquadStatusEffect {
  id: string;
  stackKey: string;
  kind: SquadStatusEffectKind;
  multiplier: number;
  sourceId: string;
  appliedAtMs: number;
  expiresAtMs: number;
}

interface LaneEffectBase {
  id: string;
  team: BattleTeam;
  lane: Lane;
  sourceId: string;
  appliedAtMs: number;
  expiresAtMs: number;
}

export interface DefendLaneEffectState extends LaneEffectBase {
  kind: "defend";
  damageTakenMultiplier: number;
  holdsPosition: boolean;
}

export interface DamageLaneEffectState extends LaneEffectBase {
  kind: "damage_over_time";
  damageType: DamageType;
  damageMultiplier: number;
  skillId: string;
  tickIntervalMs: number;
  nextTickAtMs: number;
}

export type LaneEffectState = DefendLaneEffectState | DamageLaneEffectState;

export interface SquadRelocationState {
  kind: RelocationKind;
  fromLane: Lane;
  toLane: Lane;
  elapsedMs: number;
  durationMs: number;
}

export interface SquadState extends SquadBlueprint {
  hp: number;
  maxHp: number;
  energy: number;
  position: BattlePosition;
  action: SquadAction;
  alive: boolean;
  attackCooldownMs: number;
  damageEnergyRemainder: number;
  moveUsed: boolean;
  basicAttackCount: number;
  fatalImmunityUsed: boolean;
  shield: number;
  skillKills: number;
  usedEffectIds: string[];
  movementRemainingMs: number;
  relocation?: SquadRelocationState;
  statuses: SquadStatusEffect[];
  targetId?: string;
}

export interface BossCastState {
  casterId: string;
  patternId: BossPatternId;
  startedAtMs: number;
  resolvesAtMs: number;
  interruptible: boolean;
  targetLane?: Lane;
}

export interface BossAiState {
  nextPatternIndex: number;
  nextCastAtMs: number;
}

export interface BattleState {
  stageId: string;
  stageType: StageType;
  tick: number;
  elapsedMs: number;
  timeLimitMs: number;
  status: BattleStatus;
  speed: BattleSpeed;
  autoSkill: boolean;
  commandPoints: number;
  activeBoonIds: string[];
  rngState: number;
  squads: Record<string, SquadState>;
  laneEffects: LaneEffectState[];
  bossSquadId?: string;
  bossCast?: BossCastState;
  bossAi?: BossAiState;
  defeatedEnemyIds: string[];
  lastEventSequence: number;
}

export interface BattleResult {
  outcome: BattleOutcome;
  reason: BattleEndReason;
  stageId: string;
  elapsedMs: number;
  defeatedEnemyIds: string[];
}

export type BattleCommand =
  | { type: "cast_skill"; squadId: string; targetLane?: Lane }
  | { type: "move_squad"; squadId: string; toLane: Lane }
  | { type: "use_order"; order: "assault" }
  | { type: "use_order"; order: "defend"; targetLane: Lane }
  | {
      type: "use_order";
      order: "emergency_support";
      squadId: string;
      toLane: Lane;
    }
  | { type: "set_auto_skill"; enabled: boolean }
  | { type: "set_speed"; speed: BattleSpeed }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "abandon" }
  | { type: "debug_win" };

export type BattleCommandRejectReason =
  | "not_running"
  | "not_paused"
  | "invalid_squad"
  | "invalid_target"
  | "not_ready"
  | "stunned"
  | "relocating"
  | "not_adjacent"
  | "move_used"
  | "lane_full"
  | "no_command_points"
  | "debug_disabled";

export type BattleCommandResult =
  | { accepted: true }
  | { accepted: false; reason: BattleCommandRejectReason };

interface BattleEventBase {
  sequence: number;
  tick: number;
  atMs: number;
}

export type BattleEvent =
  | (BattleEventBase & { type: "battle_started"; stageId: string })
  | (BattleEventBase & {
      type: "damage_resolved";
      sourceId: string;
      targetId: string;
      amount: number;
      damageType: DamageType;
      critical: boolean;
      troopMultiplier: number;
      skillId?: string;
    })
  | (BattleEventBase & {
      type: "heal_resolved";
      sourceId: string;
      targetId: string;
      amount: number;
      skillId: string;
    })
  | (BattleEventBase & {
      type: "energy_changed";
      squadId: string;
      from: number;
      to: number;
      reason: "basic_attack" | "damage_taken" | "skill_cast";
    })
  | (BattleEventBase & {
      type: "skill_cast";
      squadId: string;
      skillId: string;
      targetLane?: Lane;
    })
  | (BattleEventBase & {
      type: "status_applied";
      squadId: string;
      effect: SquadStatusEffect;
    })
  | (BattleEventBase & {
      type: "status_expired";
      squadId: string;
      effectId: string;
    })
  | (BattleEventBase & {
      type: "lane_effect_applied";
      effect: LaneEffectState;
    })
  | (BattleEventBase & {
      type: "lane_effect_expired";
      effectId: string;
      lane: Lane;
    })
  | (BattleEventBase & {
      type: "relocation_started";
      squadId: string;
      kind: RelocationKind;
      fromLane: Lane;
      toLane: Lane;
      durationMs: number;
    })
  | (BattleEventBase & {
      type: "relocation_completed";
      squadId: string;
      kind: RelocationKind;
      fromLane: Lane;
      toLane: Lane;
    })
  | (BattleEventBase & {
      type: "basic_attack";
      sourceId: string;
      targetId: string;
    })
  | (BattleEventBase & { type: "squad_defeated"; squadId: string })
  | (BattleEventBase & {
      type: "order_used";
      order: BattleOrder;
      remainingPoints: number;
      targetLane?: Lane;
      squadId?: string;
    })
  | (BattleEventBase & {
      type: "boss_telegraph";
      casterId: string;
      patternId: BossPatternId;
      resolvesAtMs: number;
      interruptible: boolean;
      targetLane?: Lane;
    })
  | (BattleEventBase & {
      type: "boss_pattern_resolved";
      casterId: string;
      patternId: BossPatternId;
      targetLane?: Lane;
    })
  | (BattleEventBase & {
      type: "boss_pattern_interrupted";
      casterId: string;
      patternId: BossPatternId;
      interruptedById: string;
    })
  | (BattleEventBase & { type: "battle_paused" })
  | (BattleEventBase & { type: "battle_resumed" })
  | (BattleEventBase & { type: "speed_changed"; speed: BattleSpeed })
  | (BattleEventBase & { type: "auto_skill_changed"; enabled: boolean })
  | (BattleEventBase & { type: "battle_ended"; result: BattleResult });

export type BattleEventPayload = {
  [Type in BattleEvent["type"]]: Omit<
    Extract<BattleEvent, { type: Type }>,
    "sequence" | "tick" | "atMs"
  >;
}[BattleEvent["type"]];
