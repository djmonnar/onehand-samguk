import { SeededRng } from "@/game/rng";
import type { Lane } from "@/types";
import {
  ASSAULT_ATTACK_MULTIPLIER,
  ASSAULT_DURATION_MS,
  ASSAULT_MOVE_SPEED_MULTIPLIER,
  BATTLEFIELD_MAX_Y,
  BATTLEFIELD_MIN_Y,
  BATTLE_TICK_MS,
  DAMAGE_ENERGY_THRESHOLD,
  DEFEND_DAMAGE_TAKEN_MULTIPLIER,
  DEFEND_DURATION_MS,
  ENERGY_MAX,
  ENERGY_PER_BASIC_ATTACK,
  ENERGY_PER_DAMAGE_THRESHOLD,
  LANE_ORDER,
  LANE_X,
  MAX_SQUADS_PER_TEAM_LANE,
  RELOCATION_DURATION_MS,
  adjacentLanes,
  areAdjacentLanes,
} from "../config";
import type {
  BattleCommand,
  BattleCommandRejectReason,
  BattleCommandResult,
  BattleEvent,
  BattleEventPayload,
  BattleResult,
  BattleSetup,
  BattleState,
  BattleTeam,
  LaneEffectState,
  RelocationKind,
  SquadState,
  SquadStatusEffect,
} from "../contracts";
import { calculateDamage } from "../formulas";
import { cloneBattleState, createInitialBattleState } from "./battle-state";
import {
  interruptBossPattern as interruptActiveBossPattern,
  updateBossPattern as updateActiveBossPattern,
} from "./boss-system";
import { castHeroSkill } from "./skill-system";
import type {
  BattleSystemContext,
  DamageOptions,
  StatusOptions,
} from "./system-context";

const ACCEPTED = { accepted: true } as const;

function rejected(reason: BattleCommandRejectReason): BattleCommandResult {
  return { accepted: false, reason };
}

function laneIndex(lane: Lane): number {
  return LANE_ORDER.indexOf(lane);
}

function teamIndex(team: BattleTeam): number {
  return team === "ally" ? 0 : 1;
}

function compareSquads(left: SquadState, right: SquadState): number {
  return (
    teamIndex(left.team) - teamIndex(right.team) ||
    laneIndex(left.lane) - laneIndex(right.lane) ||
    left.id.localeCompare(right.id)
  );
}

function isTerminal(state: BattleState): boolean {
  return (
    state.status === "victory" ||
    state.status === "defeat" ||
    state.status === "abandoned"
  );
}

/**
 * Deterministic, headless battle simulation. Phaser and React are consumers of
 * snapshots and events; neither is allowed to calculate combat outcomes.
 */
export class BattleEngine {
  private readonly rng: SeededRng;
  private readonly debugEnabled: boolean;
  private readonly pendingEvents: BattleEvent[] = [];
  private state: BattleState;
  private accumulatorMs = 0;

  public constructor(setup: BattleSetup) {
    if (!Number.isFinite(setup.timeLimitMs) || setup.timeLimitMs <= 0) {
      throw new RangeError("Battle time limit must be positive");
    }
    this.state = createInitialBattleState(setup);
    this.rng = new SeededRng(setup.seed);
    this.debugEnabled = setup.debug;
    this.emit({ type: "battle_started", stageId: setup.stageId });
  }

  public advance(realDeltaMs: number): void {
    if (!Number.isFinite(realDeltaMs) || realDeltaMs < 0) {
      throw new RangeError("Battle delta must be a finite non-negative number");
    }
    if (this.state.status !== "running") {
      return;
    }

    this.accumulatorMs += realDeltaMs * this.state.speed;
    while (
      this.accumulatorMs >= BATTLE_TICK_MS &&
      this.state.status === "running"
    ) {
      this.accumulatorMs -= BATTLE_TICK_MS;
      this.step();
    }
  }

  public dispatch(command: BattleCommand): BattleCommandResult {
    switch (command.type) {
      case "pause":
        if (this.state.status !== "running") {
          return rejected("not_running");
        }
        this.state.status = "paused";
        this.emit({ type: "battle_paused" });
        return ACCEPTED;
      case "resume":
        if (this.state.status !== "paused") {
          return rejected("not_paused");
        }
        this.state.status = "running";
        this.emit({ type: "battle_resumed" });
        return ACCEPTED;
      case "set_speed":
        if (isTerminal(this.state)) {
          return rejected("not_running");
        }
        this.state.speed = command.speed;
        this.emit({ type: "speed_changed", speed: command.speed });
        return ACCEPTED;
      case "set_auto_skill":
        if (isTerminal(this.state)) {
          return rejected("not_running");
        }
        this.state.autoSkill = command.enabled;
        this.emit({ type: "auto_skill_changed", enabled: command.enabled });
        return ACCEPTED;
      case "cast_skill":
        if (this.state.status !== "running") {
          return rejected("not_running");
        }
        return this.castSkill(command.squadId, command.targetLane);
      case "move_squad":
        if (this.state.status !== "running") {
          return rejected("not_running");
        }
        return this.moveSquad(command.squadId, command.toLane);
      case "use_order":
        if (this.state.status !== "running") {
          return rejected("not_running");
        }
        return this.useOrder(command);
      case "abandon":
        if (isTerminal(this.state)) {
          return rejected("not_running");
        }
        this.finishBattle("defeat", "abandoned");
        return ACCEPTED;
      case "debug_win":
        if (!this.debugEnabled) {
          return rejected("debug_disabled");
        }
        if (isTerminal(this.state)) {
          return rejected("not_running");
        }
        this.defeatAllEnemiesForDebug();
        this.finishBattle("victory", "debug");
        return ACCEPTED;
    }
  }

  public getSnapshot(): BattleState {
    this.state.rngState = this.rng.snapshot();
    return cloneBattleState(this.state);
  }

  public drainEvents(): BattleEvent[] {
    return this.pendingEvents.splice(0, this.pendingEvents.length);
  }

  private step(): void {
    this.state.tick += 1;
    this.state.elapsedMs += BATTLE_TICK_MS;

    this.processPeriodicEffects();
    this.expireEffects();
    this.prepareSquadsForTick();
    this.updateRelocations();
    this.processAutoSkills();
    this.updateBossPattern();
    this.processSquadAi();
    this.evaluateOutcome();
    this.state.rngState = this.rng.snapshot();
  }

  private emit(payload: BattleEventPayload): void {
    this.state.lastEventSequence += 1;
    this.pendingEvents.push({
      ...payload,
      sequence: this.state.lastEventSequence,
      tick: this.state.tick,
      atMs: this.state.elapsedMs,
    } as BattleEvent);
  }

  private orderedSquads(): SquadState[] {
    return Object.values(this.state.squads).sort(compareSquads);
  }

  private orderedLivingSquads(team?: BattleTeam): SquadState[] {
    return this.orderedSquads().filter(
      (squad) => squad.alive && (team === undefined || squad.team === team),
    );
  }

  private createSystemContext(): BattleSystemContext {
    return {
      state: this.state,
      rng: this.rng,
      orderedLivingSquads: (team) => this.orderedLivingSquads(team),
      emit: (payload) => this.emit(payload),
      attackPower: (squad) => this.attackPower(squad),
      dealDamage: (source, target, options) =>
        this.dealDamage(source, target, options),
      changeEnergy: (squad, value, reason) =>
        this.changeEnergy(squad, value, reason),
      applyStatus: (target, options) => this.applyStatus(target, options),
      applyStun: (target, sourceId, durationMs) =>
        this.applyStun(target, sourceId, durationMs),
      isStunned: (squad) => this.isStunned(squad),
    };
  }

  private expireEffects(): void {
    for (const squad of this.orderedSquads()) {
      const active: SquadStatusEffect[] = [];
      for (const effect of squad.statuses) {
        if (effect.expiresAtMs <= this.state.elapsedMs) {
          this.emit({
            type: "status_expired",
            squadId: squad.id,
            effectId: effect.id,
          });
        } else {
          active.push(effect);
        }
      }
      squad.statuses = active;
    }

    const activeLaneEffects: LaneEffectState[] = [];
    for (const effect of this.state.laneEffects) {
      if (effect.expiresAtMs <= this.state.elapsedMs) {
        this.emit({
          type: "lane_effect_expired",
          effectId: effect.id,
          lane: effect.lane,
        });
      } else {
        activeLaneEffects.push(effect);
      }
    }
    this.state.laneEffects = activeLaneEffects;
  }

  private processPeriodicEffects(): void {
    for (const effect of this.state.laneEffects) {
      if (effect.kind !== "damage_over_time") {
        continue;
      }
      const source = this.state.squads[effect.sourceId];
      if (source === undefined) {
        continue;
      }
      while (
        effect.nextTickAtMs <= this.state.elapsedMs &&
        effect.nextTickAtMs <= effect.expiresAtMs
      ) {
        for (const target of this.orderedLivingSquads(effect.team).filter(
          (candidate) => candidate.lane === effect.lane,
        )) {
          this.dealDamage(source, target, {
            damageType: effect.damageType,
            skillMultiplier: effect.damageMultiplier,
            skillPowerMultiplier: source.stats.skillPower,
            skillId: effect.skillId,
            allowDefeatedSource: true,
          });
        }
        effect.nextTickAtMs += effect.tickIntervalMs;
      }
    }
  }

  private prepareSquadsForTick(): void {
    for (const squad of this.orderedSquads()) {
      if (!squad.alive) {
        squad.action = "defeated";
        continue;
      }

      squad.attackCooldownMs = Math.max(
        0,
        squad.attackCooldownMs -
          BATTLE_TICK_MS * this.attackSpeedMultiplier(squad),
      );

      if (this.isStunned(squad)) {
        squad.action = "stunned";
      } else if (squad.relocation !== undefined) {
        squad.action = "relocating";
      } else {
        squad.action = "idle";
      }
    }
  }

  private updateRelocations(): void {
    for (const squad of this.orderedLivingSquads()) {
      const relocation = squad.relocation;
      if (
        relocation === undefined ||
        this.isStunned(squad) ||
        this.isPositionHeld(squad)
      ) {
        continue;
      }

      relocation.elapsedMs = Math.min(
        relocation.durationMs,
        relocation.elapsedMs + BATTLE_TICK_MS,
      );
      squad.movementRemainingMs = Math.max(
        0,
        relocation.durationMs - relocation.elapsedMs,
      );
      const progress =
        relocation.durationMs === 0
          ? 1
          : relocation.elapsedMs / relocation.durationMs;
      squad.position.x =
        LANE_X[relocation.fromLane] +
        (LANE_X[relocation.toLane] - LANE_X[relocation.fromLane]) * progress;

      if (relocation.elapsedMs < relocation.durationMs) {
        continue;
      }

      const { kind, fromLane, toLane } = relocation;
      squad.lane = toLane;
      squad.position.x = LANE_X[toLane];
      squad.movementRemainingMs = 0;
      delete squad.relocation;
      squad.action = "idle";
      this.emit({
        type: "relocation_completed",
        squadId: squad.id,
        kind,
        fromLane,
        toLane,
      });
    }
  }

  private processAutoSkills(): void {
    if (!this.state.autoSkill) {
      return;
    }
    for (const squad of this.orderedLivingSquads("ally")) {
      if (squad.energy >= ENERGY_MAX) {
        this.castSkill(squad.id);
      }
    }
  }

  private updateBossPattern(): void {
    updateActiveBossPattern(this.createSystemContext());
  }

  private processSquadAi(): void {
    for (const squad of this.orderedLivingSquads()) {
      if (
        this.isStunned(squad) ||
        squad.relocation !== undefined ||
        squad.action === "casting" ||
        this.state.bossCast?.casterId === squad.id
      ) {
        continue;
      }

      const target = this.nearestLaneTarget(squad);
      if (target === undefined) {
        squad.targetId = undefined;
        this.tryAutoSupport(squad);
        continue;
      }

      squad.targetId = target.id;
      const distance = Math.abs(target.position.y - squad.position.y);
      if (distance > squad.stats.range) {
        if (!this.isPositionHeld(squad)) {
          const stepDistance = Math.min(
            this.moveSpeed(squad) * (BATTLE_TICK_MS / 1_000),
            distance - squad.stats.range,
          );
          squad.position.y +=
            Math.sign(target.position.y - squad.position.y) * stepDistance;
          squad.position.y = Math.max(
            BATTLEFIELD_MIN_Y,
            Math.min(BATTLEFIELD_MAX_Y, squad.position.y),
          );
          squad.action = "moving";
        }
        continue;
      }

      if (squad.attackCooldownMs > 0) {
        continue;
      }

      squad.action = "attacking";
      this.emit({
        type: "basic_attack",
        sourceId: squad.id,
        targetId: target.id,
      });
      this.dealDamage(squad, target, {
        damageType: "physical",
        skillMultiplier: 1,
      });
      squad.attackCooldownMs = squad.stats.attackIntervalMs;
      if (squad.team === "ally") {
        this.changeEnergy(
          squad,
          squad.energy + ENERGY_PER_BASIC_ATTACK,
          "basic_attack",
        );
      }
    }
  }

  private nearestLaneTarget(source: SquadState): SquadState | undefined {
    return this.orderedLivingSquads(source.team === "ally" ? "enemy" : "ally")
      .filter((candidate) => candidate.lane === source.lane)
      .sort(
        (left, right) =>
          Math.abs(left.position.y - source.position.y) -
            Math.abs(right.position.y - source.position.y) ||
          left.id.localeCompare(right.id),
      )[0];
  }

  private tryAutoSupport(squad: SquadState): void {
    const enemyTeam = squad.team === "ally" ? "enemy" : "ally";
    const enemies = this.orderedLivingSquads(enemyTeam);
    if (enemies.length === 0 || squad.relocation !== undefined) {
      return;
    }

    const currentDistance = Math.min(
      ...enemies.map((enemy) =>
        Math.abs(laneIndex(enemy.lane) - laneIndex(squad.lane)),
      ),
    );
    const candidates = adjacentLanes(squad.lane)
      .filter(
        (lane) =>
          this.laneReservationCount(squad.team, lane, squad.id) <
          MAX_SQUADS_PER_TEAM_LANE,
      )
      .map((lane) => {
        const friendlies = this.orderedLivingSquads(squad.team).filter(
          (friendly) => friendly.id !== squad.id && friendly.lane === lane,
        );
        const friendlyHpRatio =
          friendlies.length === 0
            ? 1
            : Math.min(...friendlies.map((unit) => unit.hp / unit.maxHp));
        const enemyCount = enemies.filter((enemy) => enemy.lane === lane).length;
        const distanceToEnemy = Math.min(
          ...enemies.map((enemy) =>
            Math.abs(laneIndex(enemy.lane) - laneIndex(lane)),
          ),
        );
        return { lane, friendlyHpRatio, enemyCount, distanceToEnemy };
      })
      .filter(
        (candidate) =>
          candidate.enemyCount > 0 || candidate.distanceToEnemy < currentDistance,
      )
      .sort(
        (left, right) =>
          left.friendlyHpRatio - right.friendlyHpRatio ||
          right.enemyCount - left.enemyCount ||
          laneIndex(left.lane) - laneIndex(right.lane),
      );

    const selected = candidates[0];
    if (selected !== undefined) {
      this.beginRelocation(squad, selected.lane, "auto", false);
    }
  }

  private castSkill(
    squadId: string,
    requestedTargetLane?: Lane,
  ): BattleCommandResult {
    const result = castHeroSkill(
      this.createSystemContext(),
      squadId,
      requestedTargetLane,
    );
    const squad = this.state.squads[squadId];
    if (
      result.accepted &&
      squad?.team === "ally" &&
      this.hasBoon("post-skill-haste")
    ) {
      this.applyStatus(squad, {
        stackKey: "boon-post-skill-haste",
        kind: "attack_speed_multiplier",
        multiplier: 1.25,
        sourceId: "boon-post-skill-haste",
        durationMs: 3_000,
      });
    }
    return result;
  }

  private dealDamage(
    source: SquadState,
    target: SquadState,
    options: DamageOptions,
  ): number {
    if ((!source.alive && options.allowDefeatedSource !== true) || !target.alive) {
      return 0;
    }
    let boonOutgoingMultiplier = 1;
    const isAlly = source.team === "ally";
    const isBasicAttack = options.skillId === undefined;
    if (
      isAlly &&
      isBasicAttack &&
      source.troopType === "cavalry" &&
      source.basicAttackCount === 0 &&
      this.hasBoon("cavalry-first-charge-up")
    ) {
      boonOutgoingMultiplier *= 1.35;
    }
    if (
      isAlly &&
      source.troopType === "spear" &&
      target.troopType === "cavalry" &&
      this.hasBoon("spear-anti-cavalry-up")
    ) {
      boonOutgoingMultiplier *= 1.2;
    }
    if (isAlly && !isBasicAttack && this.hasBoon("all-skill-damage-up")) {
      boonOutgoingMultiplier *= 1.15;
    }
    if (isAlly && isBasicAttack && source.basicAttackCount === 0) {
      boonOutgoingMultiplier *=
        1 +
        this.effectNumber(source, "first-charge-damage", "damageRate") +
        this.effectNumber(source, "opening-charge-up", "damageRate");
    }
    const highHpThreshold = this.effectNumber(
      source,
      "high-hp-target-damage",
      "hpThreshold",
    );
    if (isAlly && highHpThreshold > 0 && target.hp / target.maxHp >= highHpThreshold) {
      boonOutgoingMultiplier *=
        1 + this.effectNumber(source, "high-hp-target-damage", "damageRate");
    }

    const calculation = calculateDamage(
      {
        attack: this.attackPower(source),
        defense: target.stats.defense,
        skillMultiplier: options.skillMultiplier,
        skillPowerMultiplier: options.skillPowerMultiplier,
        attackerTroopType: source.troopType,
        defenderTroopType: target.troopType,
        damageType: options.damageType,
        critRate: source.stats.critRate,
        critDamage: source.stats.critDamage,
        outgoingMultiplier:
          (options.outgoingMultiplier ?? 1) * boonOutgoingMultiplier,
        incomingMultiplier: this.incomingDamageMultiplier(target),
      },
      this.rng,
    );
    let amount = Math.min(target.hp, calculation.amount);
    if (isBasicAttack) {
      source.basicAttackCount += 1;
    }
    if (target.shield > 0 && amount > 0) {
      const absorbed = Math.min(target.shield, amount);
      target.shield -= absorbed;
      amount -= absorbed;
    }
    if (
      target.team === "ally" &&
      amount >= target.hp &&
      !target.fatalImmunityUsed &&
      this.hasBoon("fatal-damage-immunity")
    ) {
      target.fatalImmunityUsed = true;
      amount = 0;
    }
    target.hp -= amount;
    this.state.rngState = this.rng.snapshot();
    this.emit({
      type: "damage_resolved",
      sourceId: source.id,
      targetId: target.id,
      amount,
      damageType: options.damageType,
      critical: calculation.critical,
      troopMultiplier: calculation.troopMultiplier,
      ...(options.skillId === undefined ? {} : { skillId: options.skillId }),
    });

    if (target.team === "ally" && amount > 0) {
      this.grantDamageEnergy(target, amount);
    }
    if (target.hp <= 0) {
      this.defeatSquad(target, source, options.skillId);
      return amount;
    }

    const lowHpShield = (target.equipmentEffects ?? []).find(
      (effect) =>
        effect.id === "low-hp-shield" &&
        !target.usedEffectIds.includes(effect.id) &&
        target.hp / target.maxHp <= Number(effect.params.hpThreshold ?? 0),
    );
    if (lowHpShield !== undefined) {
      target.usedEffectIds.push(lowHpShield.id);
      target.shield += Math.max(
        1,
        Math.round(target.maxHp * Number(lowHpShield.params.shieldRate ?? 0)),
      );
    }

    const burnChance = this.effectNumber(source, "basic-attack-burn", "chance");
    if (
      isBasicAttack &&
      source.team === "ally" &&
      target.alive &&
      burnChance > 0 &&
      this.rng.chance(Math.max(0, Math.min(1, burnChance)))
    ) {
      this.dealDamage(source, target, {
        damageType: "strategy",
        skillMultiplier: this.effectNumber(
          source,
          "basic-attack-burn",
          "damageRatePerSecond",
        ),
        skillId: "equipment-burn",
      });
    }

    const counterChance = this.effectNumber(target, "counter-on-hit", "chance");
    if (
      options.skillId !== "equipment-counter" &&
      amount > 0 &&
      source.alive &&
      target.alive &&
      counterChance > 0 &&
      this.rng.chance(Math.max(0, Math.min(1, counterChance)))
    ) {
      this.dealDamage(target, source, {
        damageType: "physical",
        skillMultiplier: this.effectNumber(target, "counter-on-hit", "attackRate"),
        skillId: "equipment-counter",
      });
    }
    return amount;
  }

  private grantDamageEnergy(target: SquadState, damage: number): void {
    const total = target.damageEnergyRemainder + damage / target.maxHp;
    const thresholds = Math.floor((total + Number.EPSILON) / DAMAGE_ENERGY_THRESHOLD);
    target.damageEnergyRemainder =
      total - thresholds * DAMAGE_ENERGY_THRESHOLD;
    if (thresholds > 0) {
      this.changeEnergy(
        target,
        target.energy + thresholds * ENERGY_PER_DAMAGE_THRESHOLD,
        "damage_taken",
      );
    }
  }

  private defeatSquad(
    squad: SquadState,
    defeatedBy?: SquadState,
    skillId?: string,
  ): void {
    if (!squad.alive) {
      return;
    }
    squad.hp = 0;
    squad.alive = false;
    squad.action = "defeated";
    squad.targetId = undefined;
    squad.movementRemainingMs = 0;
    delete squad.relocation;
    if (
      squad.team === "enemy" &&
      !this.state.defeatedEnemyIds.includes(squad.id)
    ) {
      this.state.defeatedEnemyIds.push(squad.id);
    }
    this.emit({ type: "squad_defeated", squadId: squad.id });
    if (
      squad.team === "enemy" &&
      defeatedBy?.team === "ally" &&
      skillId === "azure-dragon-fury"
    ) {
      const energy = this.effectNumber(
        defeatedBy,
        "azure-dragon-exclusive",
        "energy",
      );
      if (energy > 0) {
        this.changeEnergy(defeatedBy, defeatedBy.energy + energy, "skill_cast");
      }
      defeatedBy.skillKills += 1;
      const threshold = this.effectNumber(
        defeatedBy,
        "azure-dragon-exclusive",
        "multiKillThreshold",
      );
      if (threshold > 0 && defeatedBy.skillKills === threshold) {
        const extraTarget = this.orderedLivingSquads("enemy")[0];
        if (extraTarget !== undefined) {
          this.dealDamage(defeatedBy, extraTarget, {
            damageType: "physical",
            skillMultiplier: this.effectNumber(
              defeatedBy,
              "azure-dragon-exclusive",
              "extraSlashRate",
            ),
            skillId: "azure-dragon-exclusive",
          });
        }
      }
    }
    if (
      squad.team === "enemy" &&
      defeatedBy?.team === "ally" &&
      defeatedBy.alive &&
      this.hasBoon("heal-on-kill")
    ) {
      const amount = Math.min(
        defeatedBy.maxHp - defeatedBy.hp,
        Math.max(1, Math.round(defeatedBy.maxHp * 0.05)),
      );
      if (amount > 0) {
        defeatedBy.hp += amount;
        this.emit({
          type: "heal_resolved",
          sourceId: defeatedBy.id,
          targetId: defeatedBy.id,
          amount,
          skillId: "boon-heal-on-kill",
        });
      }
    }
  }

  private hasBoon(boonId: string): boolean {
    return this.state.activeBoonIds.includes(boonId);
  }

  private effectNumber(
    squad: SquadState,
    effectId: string,
    param: string,
  ): number {
    return (squad.equipmentEffects ?? [])
      .filter((effect) => effect.id === effectId)
      .reduce((sum, effect) => sum + Number(effect.params[param] ?? 0), 0);
  }

  private changeEnergy(
    squad: SquadState,
    value: number,
    reason: "basic_attack" | "damage_taken" | "skill_cast",
  ): void {
    const from = squad.energy;
    const to = Math.max(0, Math.min(ENERGY_MAX, Math.floor(value)));
    squad.energy = to;
    if (from !== to) {
      this.emit({
        type: "energy_changed",
        squadId: squad.id,
        from,
        to,
        reason,
      });
    }
  }

  private applyStun(
    target: SquadState,
    sourceId: string,
    durationMs: number,
  ): void {
    if (durationMs <= 0) {
      return;
    }
    this.applyStatus(target, {
      stackKey: "stun",
      kind: "stun",
      multiplier: 1,
      sourceId,
      durationMs,
    });
    if (target.id === this.state.bossSquadId) {
      interruptActiveBossPattern(this.createSystemContext(), sourceId);
    }
  }

  private applyStatus(target: SquadState, options: StatusOptions): void {
    if (options.durationMs <= 0) {
      return;
    }
    const effect: SquadStatusEffect = {
      id: options.stackKey,
      stackKey: options.stackKey,
      kind: options.kind,
      multiplier: options.multiplier,
      sourceId: options.sourceId,
      appliedAtMs: this.state.elapsedMs,
      expiresAtMs: this.state.elapsedMs + options.durationMs,
    };
    target.statuses = target.statuses
      .filter((candidate) => candidate.stackKey !== options.stackKey)
      .concat(effect)
      .sort((left, right) => left.stackKey.localeCompare(right.stackKey));
    this.emit({
      type: "status_applied",
      squadId: target.id,
      effect: { ...effect },
    });
  }

  private moveSquad(squadId: string, toLane: Lane): BattleCommandResult {
    const squad = this.state.squads[squadId];
    const reason = this.validatePlayerRelocation(squad, toLane);
    if (reason !== undefined) {
      return rejected(reason);
    }
    this.beginRelocation(squad, toLane, "manual", true);
    return ACCEPTED;
  }

  private validatePlayerRelocation(
    squad: SquadState | undefined,
    toLane: Lane,
  ): BattleCommandRejectReason | undefined {
    if (squad === undefined || squad.team !== "ally" || !squad.alive) {
      return "invalid_squad";
    }
    if (!areAdjacentLanes(squad.lane, toLane)) {
      return "not_adjacent";
    }
    if (squad.moveUsed) {
      return "move_used";
    }
    if (
      squad.relocation !== undefined &&
      squad.relocation.kind !== "auto"
    ) {
      return "relocating";
    }
    if (
      this.laneReservationCount(squad.team, toLane, squad.id) >=
      MAX_SQUADS_PER_TEAM_LANE
    ) {
      return "lane_full";
    }
    return undefined;
  }

  private beginRelocation(
    squad: SquadState,
    toLane: Lane,
    kind: RelocationKind,
    consumeMove: boolean,
  ): void {
    const fromLane = squad.lane;
    if (consumeMove) {
      squad.moveUsed = true;
    }
    squad.relocation = {
      kind,
      fromLane,
      toLane,
      elapsedMs: 0,
      durationMs: RELOCATION_DURATION_MS,
    };
    squad.position.x = LANE_X[fromLane];
    squad.movementRemainingMs = RELOCATION_DURATION_MS;
    squad.action = "relocating";
    this.emit({
      type: "relocation_started",
      squadId: squad.id,
      kind,
      fromLane,
      toLane,
      durationMs: RELOCATION_DURATION_MS,
    });
  }

  private completeEmergencyRelocation(
    squad: SquadState,
    toLane: Lane,
  ): void {
    const fromLane = squad.lane;
    squad.moveUsed = true;
    delete squad.relocation;
    squad.lane = toLane;
    squad.position.x = LANE_X[toLane];
    squad.movementRemainingMs = 0;
    squad.action = "idle";
    this.emit({
      type: "relocation_started",
      squadId: squad.id,
      kind: "emergency",
      fromLane,
      toLane,
      durationMs: 0,
    });
    this.emit({
      type: "relocation_completed",
      squadId: squad.id,
      kind: "emergency",
      fromLane,
      toLane,
    });
  }

  private laneReservationCount(
    team: BattleTeam,
    lane: Lane,
    excludeSquadId?: string,
  ): number {
    let count = 0;
    for (const squad of this.orderedLivingSquads(team)) {
      if (squad.id === excludeSquadId) {
        continue;
      }
      if (squad.lane === lane) {
        count += 1;
      }
      if (
        squad.relocation?.toLane === lane &&
        squad.relocation.fromLane !== lane
      ) {
        count += 1;
      }
    }
    return count;
  }

  private useOrder(
    command: Extract<BattleCommand, { type: "use_order" }>,
  ): BattleCommandResult {
    if (this.state.commandPoints <= 0) {
      return rejected("no_command_points");
    }

    if (command.order === "assault") {
      this.state.commandPoints -= 1;
      for (const ally of this.orderedLivingSquads("ally")) {
        this.applyStatus(ally, {
          stackKey: "order-assault-attack",
          kind: "attack_multiplier",
          multiplier: ASSAULT_ATTACK_MULTIPLIER,
          sourceId: "command",
          durationMs: ASSAULT_DURATION_MS,
        });
        this.applyStatus(ally, {
          stackKey: "order-assault-move",
          kind: "move_speed_multiplier",
          multiplier: ASSAULT_MOVE_SPEED_MULTIPLIER,
          sourceId: "command",
          durationMs: ASSAULT_DURATION_MS,
        });
      }
      this.emit({
        type: "order_used",
        order: command.order,
        remainingPoints: this.state.commandPoints,
      });
      return ACCEPTED;
    }

    if (command.order === "defend") {
      const hasTarget = this.orderedLivingSquads("ally").some(
        (squad) => squad.lane === command.targetLane,
      );
      if (!hasTarget) {
        return rejected("invalid_target");
      }
      this.state.commandPoints -= 1;
      const effect: LaneEffectState = {
        id: `order-defend-${command.targetLane}`,
        kind: "defend",
        team: "ally",
        lane: command.targetLane,
        sourceId: "command",
        damageTakenMultiplier: DEFEND_DAMAGE_TAKEN_MULTIPLIER,
        holdsPosition: true,
        appliedAtMs: this.state.elapsedMs,
        expiresAtMs: this.state.elapsedMs + DEFEND_DURATION_MS,
      };
      this.state.laneEffects = this.state.laneEffects
        .filter(
          (candidate) =>
            !(
              candidate.kind === "defend" &&
              candidate.team === "ally" &&
              candidate.lane === command.targetLane
            ),
        )
        .concat(effect);
      this.emit({ type: "lane_effect_applied", effect: { ...effect } });
      this.emit({
        type: "order_used",
        order: command.order,
        remainingPoints: this.state.commandPoints,
        targetLane: command.targetLane,
      });
      return ACCEPTED;
    }

    const squad = this.state.squads[command.squadId];
    const reason = this.validatePlayerRelocation(squad, command.toLane);
    if (reason !== undefined) {
      return rejected(reason);
    }
    this.state.commandPoints -= 1;
    this.completeEmergencyRelocation(squad, command.toLane);
    this.emit({
      type: "order_used",
      order: command.order,
      remainingPoints: this.state.commandPoints,
      squadId: squad.id,
      targetLane: command.toLane,
    });
    return ACCEPTED;
  }

  private attackPower(squad: SquadState): number {
    return (
      squad.stats.attack *
      squad.statuses
        .filter((effect) => effect.kind === "attack_multiplier")
        .reduce((product, effect) => product * effect.multiplier, 1)
    );
  }

  private moveSpeed(squad: SquadState): number {
    return (
      squad.stats.moveSpeed *
      squad.statuses
        .filter((effect) => effect.kind === "move_speed_multiplier")
        .reduce((product, effect) => product * effect.multiplier, 1)
    );
  }

  private attackSpeedMultiplier(squad: SquadState): number {
    return squad.statuses
      .filter((effect) => effect.kind === "attack_speed_multiplier")
      .reduce((product, effect) => product * effect.multiplier, 1);
  }

  private incomingDamageMultiplier(squad: SquadState): number {
    return this.state.laneEffects.reduce(
      (product, effect) =>
        effect.kind === "defend" &&
        effect.team === squad.team &&
        effect.lane === squad.lane
          ? product * effect.damageTakenMultiplier
          : product,
      1,
    );
  }

  private isPositionHeld(squad: SquadState): boolean {
    return this.state.laneEffects.some(
      (effect) =>
        effect.kind === "defend" &&
        effect.team === squad.team &&
        effect.lane === squad.lane &&
        effect.holdsPosition,
    );
  }

  private isStunned(squad: SquadState): boolean {
    return squad.statuses.some((effect) => effect.kind === "stun");
  }

  private evaluateOutcome(): void {
    if (this.state.status !== "running") {
      return;
    }
    const enemiesAlive = this.orderedLivingSquads("enemy");
    const alliesAlive = this.orderedLivingSquads("ally");
    const boss =
      this.state.bossSquadId === undefined
        ? undefined
        : this.state.squads[this.state.bossSquadId];

    if (this.state.stageType === "boss" && boss !== undefined && !boss.alive) {
      this.finishBattle("victory", "boss_defeated");
      return;
    }
    if (enemiesAlive.length === 0) {
      this.finishBattle("victory", "enemy_eliminated");
      return;
    }
    if (alliesAlive.length === 0) {
      this.finishBattle("defeat", "allies_eliminated");
      return;
    }
    if (this.state.elapsedMs >= this.state.timeLimitMs) {
      this.state.elapsedMs = this.state.timeLimitMs;
      this.finishBattle("defeat", "timeout");
    }
  }

  private finishBattle(
    outcome: "victory" | "defeat",
    reason: BattleResult["reason"],
  ): void {
    if (isTerminal(this.state)) {
      return;
    }
    this.state.status =
      reason === "abandoned"
        ? "abandoned"
        : outcome === "victory"
          ? "victory"
          : "defeat";
    delete this.state.bossCast;
    const result: BattleResult = {
      outcome,
      reason,
      stageId: this.state.stageId,
      elapsedMs: this.state.elapsedMs,
      defeatedEnemyIds: [...this.state.defeatedEnemyIds],
    };
    this.emit({ type: "battle_ended", result });
  }

  private defeatAllEnemiesForDebug(): void {
    for (const enemy of this.orderedLivingSquads("enemy")) {
      this.defeatSquad(enemy);
    }
  }
}
