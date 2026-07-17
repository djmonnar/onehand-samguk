import { getActiveSkillPowerMultiplier, getSkillById } from "@/data";
import type { Lane, SkillDefinition } from "@/types";
import { ENERGY_MAX } from "../config";
import type {
  BattleCommandResult,
  SquadState,
} from "../contracts";
import { calculateHealing } from "../formulas";
import type { BattleSystemContext } from "./system-context";

const ACCEPTED = { accepted: true } as const;

function effectNumber(
  squad: SquadState,
  effectId: string,
  param: string,
): number {
  return (squad.equipmentEffects ?? [])
    .filter((effect) => effect.id === effectId)
    .reduce((sum, effect) => sum + Number(effect.params[param] ?? 0), 0);
}

function skillLevelMultiplier(caster: SquadState): number {
  return getActiveSkillPowerMultiplier(caster.activeSkillLevel ?? 1);
}

function hasValidSkillTarget(
  context: BattleSystemContext,
  caster: SquadState,
  skill: SkillDefinition,
  requestedTargetLane?: Lane,
): boolean {
  if (skill.target === "all_allies" || skill.target === "self") {
    return true;
  }
  if (skill.target === "current_lane_enemies") {
    return context
      .orderedLivingSquads("enemy")
      .some((target) => target.lane === caster.lane);
  }
  if (skill.target === "selected_lane_enemies") {
    const targetLane = requestedTargetLane ?? caster.lane;
    return context
      .orderedLivingSquads("enemy")
      .some((target) => target.lane === targetLane);
  }
  if (skill.target === "lowest_hp_enemy") {
    return context
      .orderedLivingSquads("enemy")
      .some((target) => target.lane === caster.lane);
  }
  return false;
}

function castLiuBeiSkill(
  context: BattleSystemContext,
  caster: SquadState,
  skill: SkillDefinition,
): void {
  const healing = calculateHealing(
    context.attackPower(caster),
    (skill.healMultiplier ?? 0) *
      skillLevelMultiplier(caster) *
      (1 +
        effectNumber(caster, "healing-power-up", "healingRate") +
        effectNumber(caster, "benevolent-resolve-exclusive", "healingRate")),
    caster.stats.skillPower,
  );
  const durationMs =
    (skill.durationMs ?? 0) +
    effectNumber(caster, "benevolent-resolve-exclusive", "durationBonusMs");
  for (const ally of context.orderedLivingSquads("ally")) {
    const amount = Math.min(healing, ally.maxHp - ally.hp);
    if (amount > 0) {
      ally.hp += amount;
      context.emit({
        type: "heal_resolved",
        sourceId: caster.id,
        targetId: ally.id,
        amount,
        skillId: skill.id,
      });
    }
    context.applyStatus(ally, {
      stackKey: "benevolent-resolve-attack",
      kind: "attack_multiplier",
      multiplier: 1 + (skill.attackBuffRate ?? 0),
      sourceId: caster.id,
      durationMs,
    });
  }
}

function castGuanYuSkill(
  context: BattleSystemContext,
  caster: SquadState,
  skill: SkillDefinition,
): void {
  const targets = context
    .orderedLivingSquads("enemy")
    .filter((target) => target.lane === caster.lane);
  for (const target of targets) {
    const executeMultiplier =
      target.hp / target.maxHp <= (skill.executeThreshold ?? 0)
        ? 1 + (skill.executeBonusRate ?? 0)
        : 1;
    context.dealDamage(caster, target, {
      damageType: skill.damageType ?? "physical",
      skillMultiplier:
        (skill.damageMultiplier ?? 1) * skillLevelMultiplier(caster),
      skillPowerMultiplier: caster.stats.skillPower,
      outgoingMultiplier: executeMultiplier,
      skillId: skill.id,
    });
  }
}

function castZhangFeiSkill(
  context: BattleSystemContext,
  caster: SquadState,
  skill: SkillDefinition,
): void {
  const targets = context
    .orderedLivingSquads("enemy")
    .filter((target) => target.lane === caster.lane);
  for (const target of targets) {
    context.dealDamage(caster, target, {
      damageType: skill.damageType ?? "physical",
      skillMultiplier:
        (skill.damageMultiplier ?? 1) * skillLevelMultiplier(caster),
      skillPowerMultiplier: caster.stats.skillPower,
      skillId: skill.id,
    });
    if (!target.alive) {
      continue;
    }
    context.applyStatus(target, {
      stackKey: "zhang-fei-roar-attack-down",
      kind: "attack_multiplier",
      multiplier: 1 - (skill.attackDebuffRate ?? 0),
      sourceId: caster.id,
      durationMs: skill.durationMs ?? 0,
    });
    context.applyStun(
      target,
      caster.id,
      (skill.stunMs ?? 0) +
        effectNumber(caster, "zhang-fei-roar-exclusive", "stunBonusMs"),
    );
  }
  const shieldRate = effectNumber(
    caster,
    "zhang-fei-roar-exclusive",
    "shieldRate",
  );
  if (shieldRate > 0) {
    caster.shield += Math.max(1, Math.round(caster.maxHp * shieldRate));
  }
}

function castZhaoYunSkill(
  context: BattleSystemContext,
  caster: SquadState,
  skill: SkillDefinition,
): void {
  const target = context
    .orderedLivingSquads("enemy")
    .filter((candidate) => candidate.lane === caster.lane)
    .sort(
      (left, right) =>
        left.hp - right.hp ||
        left.hp / left.maxHp - right.hp / right.maxHp ||
        left.id.localeCompare(right.id),
    )[0];
  if (target === undefined) {
    return;
  }

  context.dealDamage(caster, target, {
    damageType: skill.damageType ?? "physical",
    skillMultiplier:
      (skill.damageMultiplier ?? 1) * skillLevelMultiplier(caster),
    skillPowerMultiplier: caster.stats.skillPower,
    skillId: skill.id,
  });
  if (!target.alive && (skill.energyOnKill ?? 0) > 0) {
    context.changeEnergy(caster, skill.energyOnKill ?? 0, "skill_cast");
  }
}

function selectedLaneTargets(
  context: BattleSystemContext,
  caster: SquadState,
  requestedTargetLane?: Lane,
): SquadState[] {
  const targetLane = requestedTargetLane ?? caster.lane;
  return context
    .orderedLivingSquads("enemy")
    .filter((target) => target.lane === targetLane);
}

function castZhouYuSkill(
  context: BattleSystemContext,
  caster: SquadState,
  skill: SkillDefinition,
  requestedTargetLane?: Lane,
): void {
  const targetLane = requestedTargetLane ?? caster.lane;
  const ticks = Math.max(1, Math.floor(skill.damageOverTimeTicks ?? 1));
  const durationMs = skill.durationMs ?? ticks * 1_000;
  const tickIntervalMs = Math.max(1, Math.floor(durationMs / ticks));
  const effect = {
    id: `${skill.id}-${caster.id}`,
    kind: "damage_over_time" as const,
    team: "enemy" as const,
    lane: targetLane,
    sourceId: caster.id,
    damageType: skill.damageType ?? "strategy",
    damageMultiplier:
      (skill.damageOverTimeMultiplier ?? 0) * skillLevelMultiplier(caster),
    skillId: skill.id,
    tickIntervalMs,
    nextTickAtMs: context.state.elapsedMs + tickIntervalMs,
    appliedAtMs: context.state.elapsedMs,
    expiresAtMs: context.state.elapsedMs + durationMs,
  };
  context.state.laneEffects = context.state.laneEffects
    .filter((candidate) => candidate.id !== effect.id)
    .concat(effect);
  context.emit({ type: "lane_effect_applied", effect: { ...effect } });
}

function castZhangJiaoSkill(
  context: BattleSystemContext,
  caster: SquadState,
  skill: SkillDefinition,
  requestedTargetLane?: Lane,
): void {
  for (const target of selectedLaneTargets(
    context,
    caster,
    requestedTargetLane,
  )) {
    context.dealDamage(caster, target, {
      damageType: skill.damageType ?? "strategy",
      skillMultiplier:
        (skill.damageMultiplier ?? 1) * skillLevelMultiplier(caster),
      skillPowerMultiplier: caster.stats.skillPower,
      skillId: skill.id,
    });
    if (target.alive) {
      context.applyStun(target, caster.id, skill.stunMs ?? 0);
    }
  }
}

export function castHeroSkill(
  context: BattleSystemContext,
  squadId: string,
  requestedTargetLane?: Lane,
): BattleCommandResult {
  const caster = context.state.squads[squadId];
  if (caster === undefined || caster.team !== "ally" || !caster.alive) {
    return { accepted: false, reason: "invalid_squad" };
  }
  if (context.isStunned(caster)) {
    return { accepted: false, reason: "stunned" };
  }
  if (caster.relocation !== undefined) {
    return { accepted: false, reason: "relocating" };
  }
  if (caster.energy < ENERGY_MAX) {
    return { accepted: false, reason: "not_ready" };
  }

  const skill =
    caster.activeSkillId === undefined
      ? undefined
      : getSkillById(caster.activeSkillId);
  const supported =
    skill?.id === "benevolent-resolve" ||
    skill?.id === "azure-dragon-fury" ||
    skill?.id === "zhang-fei-roar" ||
    skill?.id === "single-rider-breakthrough" ||
    skill?.id === "linked-fire-stratagem" ||
    skill?.id === "yellow-sky-lightning";
  if (
    skill === undefined ||
    !supported ||
    !hasValidSkillTarget(context, caster, skill, requestedTargetLane)
  ) {
    return { accepted: false, reason: "invalid_target" };
  }

  context.changeEnergy(caster, 0, "skill_cast");
  caster.skillKills = 0;
  caster.action = "casting";
  const targetLane =
    skill.target === "current_lane_enemies" ||
    skill.target === "selected_lane_enemies"
      ? requestedTargetLane ?? caster.lane
      : requestedTargetLane;
  context.emit({
    type: "skill_cast",
    squadId: caster.id,
    skillId: skill.id,
    ...(targetLane === undefined ? {} : { targetLane }),
  });

  if (skill.id === "benevolent-resolve") {
    castLiuBeiSkill(context, caster, skill);
  } else if (skill.id === "azure-dragon-fury") {
    castGuanYuSkill(context, caster, skill);
  } else if (skill.id === "zhang-fei-roar") {
    castZhangFeiSkill(context, caster, skill);
  } else if (skill.id === "single-rider-breakthrough") {
    castZhaoYunSkill(context, caster, skill);
  } else if (skill.id === "linked-fire-stratagem") {
    castZhouYuSkill(context, caster, skill, requestedTargetLane);
  } else {
    castZhangJiaoSkill(context, caster, skill, requestedTargetLane);
  }
  return ACCEPTED;
}
