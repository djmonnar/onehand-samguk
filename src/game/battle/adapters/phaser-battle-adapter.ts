import * as Phaser from "phaser";
import {
  BattleEngine,
  createBattleSetup,
  type BattleEvent,
  type BattleState,
  type SquadState,
} from "@/game/battle";
import { getStageById } from "@/data";
import type { Formation, GameSave, Lane } from "@/types";
import { BattleScene } from "../scenes/battle-scene";
import { DEFAULT_BATTLE_SEED } from "../config";
import type {
  BattleSceneBridge,
  BattleViewEvent,
  BattleViewSnapshot,
  BattleViewSquad,
  PhaserBattleController,
  SquadViewState,
} from "./battle-view";
import { engineCommand } from "./engine-command";

interface PhaserBattleCompletion {
  outcome: "victory" | "defeat";
  stageId: string;
  elapsedMs: number;
  defeatedEnemyIds: string[];
}

export interface CreatePhaserBattleAdapterOptions {
  parent: HTMLElement;
  save: GameSave;
  formation: Formation;
  stageId: string;
  debug: boolean;
  onSnapshot: (snapshot: BattleViewSnapshot) => void;
  onComplete: (result: PhaserBattleCompletion) => void;
}

function viewState(action: SquadState["action"]): SquadViewState {
  if (action === "relocating") {
    return "moving";
  }
  return action;
}

function viewSquad(squad: SquadState): BattleViewSquad {
  return {
    id: squad.id,
    ...(squad.heroId === undefined ? {} : { heroId: squad.heroId }),
    name: squad.name,
    side: squad.team,
    lane: squad.lane,
    troopType: squad.troopType,
    hp: squad.hp,
    maxHp: squad.maxHp,
    energy: squad.energy,
    maxEnergy: 100,
    x: squad.position.x,
    y: squad.position.y,
    alive: squad.alive,
    state: viewState(squad.action),
    isBoss: squad.isBoss ?? false,
    movementRemaining: squad.moveUsed ? 0 : 1,
  };
}

function eventText(event: BattleEvent): BattleViewEvent | null {
  const id = `event-${event.sequence}`;
  switch (event.type) {
    case "damage_resolved":
      return {
        id,
        kind: event.critical ? "critical" : "damage",
        squadId: event.targetId,
        amount: event.amount,
        ...(event.critical ? { text: `치명타 -${event.amount}` } : {}),
      };
    case "heal_resolved":
      return { id, kind: "heal", squadId: event.targetId, amount: event.amount };
    case "skill_cast":
      return { id, kind: "skill", squadId: event.squadId, text: "필살!" };
    case "status_applied":
      return {
        id,
        kind: "status",
        squadId: event.squadId,
        text: event.effect.kind === "stun"
          ? "기절"
          : event.effect.multiplier < 1
            ? "약화"
            : "강화",
      };
    case "order_used":
      return event.squadId === undefined
        ? null
        : { id, kind: "status", squadId: event.squadId, text: "군령" };
    case "boss_pattern_interrupted":
      return { id, kind: "status", squadId: event.casterId, text: "시전 중단!" };
    case "squad_defeated":
      return { id, kind: "status", squadId: event.squadId, text: "격파" };
    default:
      return null;
  }
}

function warningLane(state: BattleState): Lane | undefined {
  if (state.bossCast?.targetLane !== undefined) {
    return state.bossCast.targetLane;
  }
  const boss = state.bossSquadId === undefined ? undefined : state.squads[state.bossSquadId];
  return boss?.lane;
}

function toViewSnapshot(
  state: BattleState,
  events: readonly BattleEvent[],
): BattleViewSnapshot {
  const lane = warningLane(state);
  const bossCast = state.bossCast;
  const warning = bossCast === undefined || lane === undefined
    ? undefined
    : {
        id: `${bossCast.patternId}-${bossCast.startedAtMs}`,
        lane,
        label: bossCast.patternId === "yellow-sky-lightning"
          ? "황천의 낙뢰"
          : "황건의 광신",
        remainingMs: Math.max(0, bossCast.resolvesAtMs - state.elapsedMs),
        totalMs: Math.max(1, bossCast.resolvesAtMs - bossCast.startedAtMs),
      };
  const status = state.status === "victory"
    ? "victory"
    : state.status === "defeat" || state.status === "abandoned"
      ? "defeat"
      : "running";

  return {
    elapsedMs: state.elapsedMs,
    remainingMs: Math.max(0, state.timeLimitMs - state.elapsedMs),
    speed: state.speed,
    paused: state.status === "paused",
    autoSkill: state.autoSkill,
    commandPoints: state.commandPoints,
    status,
    squads: Object.values(state.squads).map(viewSquad),
    events: events.flatMap((event) => {
      const viewEvent = eventText(event);
      return viewEvent === null ? [] : [viewEvent];
    }),
    ...(warning === undefined ? {} : { warning }),
  };
}

export function createPhaserBattleAdapter({
  parent,
  save,
  formation,
  stageId,
  debug,
  onSnapshot,
  onComplete,
}: CreatePhaserBattleAdapterOptions): PhaserBattleController {
  const stage = getStageById(stageId);
  if (stage === undefined) {
    throw new Error(`알 수 없는 전투 스테이지입니다: ${stageId}`);
  }

  const setup = createBattleSetup({
    save,
    formation,
    stage,
    debug,
    ...(debug ? { seed: save.debugRngSeed ?? DEFAULT_BATTLE_SEED } : {}),
  });
  const engine = new BattleEngine(setup);
  let destroyed = false;
  let didComplete = false;
  let lastReactEmitAt = -Infinity;
  let latestSnapshot = toViewSnapshot(engine.getSnapshot(), engine.drainEvents());

  const consumeEngineEvents = (forceReactUpdate: boolean): BattleViewSnapshot => {
    const events = engine.drainEvents();
    const state = engine.getSnapshot();
    latestSnapshot = toViewSnapshot(state, events);

    for (const event of events) {
      if (event.type === "battle_ended" && !didComplete && !destroyed) {
        didComplete = true;
        onComplete({
          outcome: event.result.outcome,
          stageId: event.result.stageId,
          elapsedMs: event.result.elapsedMs,
          defeatedEnemyIds: [...event.result.defeatedEnemyIds],
        });
      }
    }

    const now = typeof performance === "undefined" ? state.elapsedMs : performance.now();
    if (!destroyed && (forceReactUpdate || now - lastReactEmitAt >= 100)) {
      lastReactEmitAt = now;
      onSnapshot(latestSnapshot);
    }
    return latestSnapshot;
  };

  const bridge: BattleSceneBridge = {
    advance: (deltaMs) => {
      if (!destroyed && !didComplete) {
        engine.advance(deltaMs);
        return consumeEngineEvents(false);
      }
      return latestSnapshot;
    },
    getSnapshot: () => latestSnapshot,
  };

  parent.replaceChildren();
  const scene = new BattleScene(bridge, save.settings.reducedMotion);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: 360,
    height: 640,
    backgroundColor: "#101922",
    scene: [scene],
    banner: false,
    render: {
      antialias: false,
      pixelArt: true,
      roundPixels: true,
    },
    scale: {
      mode: Phaser.Scale.NONE,
      autoCenter: Phaser.Scale.NO_CENTER,
      width: 360,
      height: 640,
    },
    fps: {
      target: 60,
      forceSetTimeOut: false,
    },
  });

  const controller: PhaserBattleController = {
    dispatch: (command) => {
      if (destroyed || didComplete) {
        return;
      }
      const mapped = engineCommand(engine.getSnapshot(), command);
      if (mapped === null) {
        return;
      }
      const result = engine.dispatch(mapped);
      if (result.accepted && command.type === "set-paused") {
        if (command.paused) {
          scene.tweens.pauseAll();
        } else {
          scene.tweens.resumeAll();
        }
      }
      consumeEngineEvents(true);
    },
    getSnapshot: () => latestSnapshot,
    destroy: () => {
      if (destroyed) {
        return;
      }
      destroyed = true;
      game.destroy(true, false);
    },
  };

  onSnapshot(latestSnapshot);
  return controller;
}
