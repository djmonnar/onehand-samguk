import type { Lane, TroopType } from "@/types";

export type BattleViewStatus = "running" | "victory" | "defeat";
export type SquadViewState = "idle" | "moving" | "attacking" | "casting" | "stunned" | "defeated";

export interface BattleViewSquad {
  id: string;
  heroId?: string;
  battleSpriteAsset?: string;
  name: string;
  side: "ally" | "enemy";
  lane: Lane;
  troopType: TroopType;
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  x: number;
  y: number;
  alive: boolean;
  state: SquadViewState;
  isBoss: boolean;
  movementRemaining: number;
}

export interface BattleViewEvent {
  id: string;
  kind: "damage" | "critical" | "heal" | "status" | "skill";
  squadId: string;
  amount?: number;
  text?: string;
}

export interface BattleViewWarning {
  id: string;
  lane: Lane;
  label: string;
  remainingMs: number;
  totalMs: number;
}

export interface BattleViewSnapshot {
  elapsedMs: number;
  remainingMs: number;
  speed: 1 | 2;
  paused: boolean;
  autoSkill: boolean;
  commandPoints: number;
  status: BattleViewStatus;
  squads: BattleViewSquad[];
  events: BattleViewEvent[];
  warning?: BattleViewWarning;
}

export type BattleOrderId = "all-charge" | "hold" | "emergency-support";

export type BattleUiCommand =
  | { type: "use-skill"; heroId: string; lane?: Lane }
  | { type: "move-lane"; heroId: string; lane: Lane }
  | { type: "use-order"; orderId: BattleOrderId; lane?: Lane; heroId?: string }
  | { type: "set-auto-skill"; enabled: boolean }
  | { type: "set-speed"; speed: 1 | 2 }
  | { type: "set-paused"; paused: boolean }
  | { type: "restart" }
  | { type: "abandon" }
  | { type: "debug-victory" };

export interface PhaserBattleController {
  dispatch: (command: BattleUiCommand) => void;
  getSnapshot: () => BattleViewSnapshot;
  destroy: () => void;
}

export interface BattleSceneBridge {
  advance: (deltaMs: number) => BattleViewSnapshot;
  getSnapshot: () => BattleViewSnapshot;
}
