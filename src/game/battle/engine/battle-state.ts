import {
  ALLY_START_Y,
  BOSS_INITIAL_CAST_DELAY_MS,
  ENEMY_START_Y,
  LANE_X,
  STARTING_COMMAND_POINTS,
} from "../config";
import type {
  BattleSetup,
  BattleState,
  SquadBlueprint,
  SquadState,
} from "../contracts";

function createSquadState(
  blueprint: SquadBlueprint,
  activeBoonIds: readonly string[],
): SquadState {
  const maxHp = Math.max(1, Math.round(blueprint.stats.maxHp));
  return {
    ...blueprint,
    stats: { ...blueprint.stats, maxHp },
    hp: maxHp,
    maxHp,
    energy:
      blueprint.team === "ally" && activeBoonIds.includes("opening-energy")
        ? 25
        : 0,
    position: {
      x: LANE_X[blueprint.lane],
      y: blueprint.team === "ally" ? ALLY_START_Y : ENEMY_START_Y,
    },
    action: "idle",
    alive: true,
    attackCooldownMs: 0,
    damageEnergyRemainder: 0,
    moveUsed: false,
    basicAttackCount: 0,
    fatalImmunityUsed: false,
    shield: 0,
    skillKills: 0,
    usedEffectIds: [],
    movementRemainingMs: 0,
    statuses:
      blueprint.team === "ally"
        ? (blueprint.equipmentEffects ?? [])
            .filter((effect) => effect.id === "opening-attack-speed")
            .map((effect) => ({
              id: effect.id,
              stackKey: effect.id,
              kind: "attack_speed_multiplier" as const,
              multiplier: 1 + Number(effect.params.attackSpeedRate ?? 0),
              sourceId: effect.id,
              appliedAtMs: 0,
              expiresAtMs: Number(effect.params.durationMs ?? 0),
            }))
        : [],
  };
}

export function createInitialBattleState(setup: BattleSetup): BattleState {
  const activeBoonIds = setup.activeBoonIds ?? [];
  const blueprints = [...setup.allies, ...setup.enemies];
  const ids = blueprints.map((squad) => squad.id);
  if (new Set(ids).size !== ids.length) {
    throw new Error("Battle squad ids must be unique");
  }

  const squads = Object.fromEntries(
    blueprints.map((squad) => [
      squad.id,
      createSquadState(squad, activeBoonIds),
    ]),
  );

  return {
    stageId: setup.stageId,
    stageType: setup.stageType,
    tick: 0,
    elapsedMs: 0,
    timeLimitMs: setup.timeLimitMs,
    status: "running",
    speed: 1,
    autoSkill: setup.autoSkill,
    commandPoints:
      STARTING_COMMAND_POINTS +
      (activeBoonIds.includes("extra-command-point") ? 1 : 0),
    activeBoonIds: [...activeBoonIds],
    rngState: setup.seed >>> 0,
    squads,
    laneEffects: [],
    ...(setup.bossSquadId === undefined
      ? {}
      : {
          bossSquadId: setup.bossSquadId,
          bossAi: {
            nextPatternIndex: 0,
            nextCastAtMs: BOSS_INITIAL_CAST_DELAY_MS,
          },
        }),
    defeatedEnemyIds: [],
    lastEventSequence: 0,
  };
}

function cloneSquad(squad: SquadState): SquadState {
  return {
    ...squad,
    stats: { ...squad.stats },
    position: { ...squad.position },
    statuses: squad.statuses.map((status) => ({ ...status })),
    equipmentEffects: squad.equipmentEffects?.map((effect) => ({
      ...effect,
      params: { ...effect.params },
    })),
    usedEffectIds: [...squad.usedEffectIds],
    ...(squad.relocation === undefined
      ? { relocation: undefined }
      : { relocation: { ...squad.relocation } }),
  };
}

export function cloneBattleState(state: BattleState): BattleState {
  return {
    ...state,
    squads: Object.fromEntries(
      Object.entries(state.squads).map(([id, squad]) => [id, cloneSquad(squad)]),
    ),
    laneEffects: state.laneEffects.map((effect) => ({ ...effect })),
    activeBoonIds: [...state.activeBoonIds],
    ...(state.bossCast === undefined
      ? { bossCast: undefined }
      : { bossCast: { ...state.bossCast } }),
    ...(state.bossAi === undefined
      ? { bossAi: undefined }
      : { bossAi: { ...state.bossAi } }),
    defeatedEnemyIds: [...state.defeatedEnemyIds],
  };
}
