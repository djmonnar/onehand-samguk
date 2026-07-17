import type { Lane } from "@/types";
import {
  BOSS_PATTERN_GAP_MS,
  BOSS_PATTERN_SEQUENCE,
  FANATICISM_ATTACK_SPEED_MULTIPLIER,
  FANATICISM_CAST_MS,
  FANATICISM_DURATION_MS,
  LANE_ORDER,
  LIGHTNING_DAMAGE_MULTIPLIER,
  LIGHTNING_STUN_MS,
  LIGHTNING_TELEGRAPH_MS,
} from "../config";
import type { BossCastState, SquadState } from "../contracts";
import type { BattleSystemContext } from "./system-context";

function advanceBossPatternSchedule(context: BattleSystemContext): void {
  const bossAi = context.state.bossAi;
  if (bossAi === undefined) {
    return;
  }
  bossAi.nextPatternIndex =
    (bossAi.nextPatternIndex + 1) % BOSS_PATTERN_SEQUENCE.length;
  bossAi.nextCastAtMs = context.state.elapsedMs + BOSS_PATTERN_GAP_MS;
}

function startBossPattern(
  context: BattleSystemContext,
  boss: SquadState,
): void {
  const bossAi = context.state.bossAi;
  if (bossAi === undefined) {
    return;
  }
  const patternId =
    BOSS_PATTERN_SEQUENCE[
      bossAi.nextPatternIndex % BOSS_PATTERN_SEQUENCE.length
    ];
  let targetLane: Lane | undefined;
  let durationMs: number;
  let interruptible: boolean;

  if (patternId === "yellow-sky-lightning") {
    const occupiedLanes = LANE_ORDER.filter((lane) =>
      context
        .orderedLivingSquads("ally")
        .some((squad) => squad.lane === lane),
    );
    if (occupiedLanes.length === 0) {
      return;
    }
    targetLane = context.rng.pick(occupiedLanes);
    durationMs = LIGHTNING_TELEGRAPH_MS;
    interruptible = false;
  } else {
    durationMs = FANATICISM_CAST_MS;
    interruptible = true;
  }

  const cast: BossCastState = {
    casterId: boss.id,
    patternId,
    startedAtMs: context.state.elapsedMs,
    resolvesAtMs: context.state.elapsedMs + durationMs,
    interruptible,
    ...(targetLane === undefined ? {} : { targetLane }),
  };
  context.state.bossCast = cast;
  boss.action = "casting";
  context.state.rngState = context.rng.snapshot();
  context.emit({
    type: "boss_telegraph",
    casterId: boss.id,
    patternId,
    resolvesAtMs: cast.resolvesAtMs,
    interruptible,
    ...(targetLane === undefined ? {} : { targetLane }),
  });
}

function resolveBossPattern(
  context: BattleSystemContext,
  cast: BossCastState,
  boss: SquadState,
): void {
  delete context.state.bossCast;
  advanceBossPatternSchedule(context);

  if (cast.patternId === "yellow-sky-lightning") {
    if (cast.targetLane !== undefined) {
      const targets = context
        .orderedLivingSquads("ally")
        .filter((squad) => squad.lane === cast.targetLane);
      for (const target of targets) {
        context.dealDamage(boss, target, {
          damageType: "strategy",
          skillMultiplier: LIGHTNING_DAMAGE_MULTIPLIER,
          skillPowerMultiplier: boss.stats.skillPower,
          skillId: cast.patternId,
        });
        if (target.alive) {
          context.applyStun(target, boss.id, LIGHTNING_STUN_MS);
        }
      }
    }
  } else {
    for (const target of context.orderedLivingSquads("enemy")) {
      context.applyStatus(target, {
        stackKey: "yellow-turban-fanaticism",
        kind: "attack_speed_multiplier",
        multiplier: FANATICISM_ATTACK_SPEED_MULTIPLIER,
        sourceId: boss.id,
        durationMs: FANATICISM_DURATION_MS,
      });
    }
  }

  // Pattern resolution consumes this tick's action; the engine prepares the
  // boss again on the next fixed step.
  boss.action = context.isStunned(boss) ? "stunned" : "casting";
  context.emit({
    type: "boss_pattern_resolved",
    casterId: boss.id,
    patternId: cast.patternId,
    ...(cast.targetLane === undefined ? {} : { targetLane: cast.targetLane }),
  });
}

export function updateBossPattern(context: BattleSystemContext): void {
  const bossId = context.state.bossSquadId;
  const bossAi = context.state.bossAi;
  if (bossId === undefined || bossAi === undefined) {
    return;
  }
  const boss = context.state.squads[bossId];
  if (boss === undefined || !boss.alive) {
    return;
  }

  const cast = context.state.bossCast;
  if (cast !== undefined) {
    boss.action = "casting";
    if (cast.resolvesAtMs <= context.state.elapsedMs) {
      resolveBossPattern(context, cast, boss);
    }
    return;
  }

  if (
    bossAi.nextCastAtMs <= context.state.elapsedMs &&
    !context.isStunned(boss) &&
    boss.relocation === undefined
  ) {
    startBossPattern(context, boss);
  }
}

export function interruptBossPattern(
  context: BattleSystemContext,
  interruptedById: string,
): void {
  const cast = context.state.bossCast;
  if (cast === undefined || !cast.interruptible) {
    return;
  }
  delete context.state.bossCast;
  advanceBossPatternSchedule(context);
  context.emit({
    type: "boss_pattern_interrupted",
    casterId: cast.casterId,
    patternId: cast.patternId,
    interruptedById,
  });
}
