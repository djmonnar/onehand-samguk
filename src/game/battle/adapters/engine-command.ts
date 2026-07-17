import type { BattleCommand, BattleState } from "../contracts";
import type { BattleUiCommand } from "./battle-view";

function allySquadId(state: BattleState, heroId: string): string | undefined {
  return Object.values(state.squads).find(
    (squad) => squad.team === "ally" && squad.heroId === heroId,
  )?.id;
}

export function engineCommand(
  state: BattleState,
  command: BattleUiCommand,
): BattleCommand | null {
  switch (command.type) {
    case "use-skill": {
      const squadId = allySquadId(state, command.heroId);
      return squadId === undefined
        ? null
        : {
            type: "cast_skill",
            squadId,
            ...(command.lane === undefined ? {} : { targetLane: command.lane }),
          };
    }
    case "move-lane": {
      const squadId = allySquadId(state, command.heroId);
      return squadId === undefined
        ? null
        : { type: "move_squad", squadId, toLane: command.lane };
    }
    case "use-order":
      if (command.orderId === "all-charge") {
        return { type: "use_order", order: "assault" };
      }
      if (command.orderId === "hold") {
        return command.lane === undefined
          ? null
          : { type: "use_order", order: "defend", targetLane: command.lane };
      }
      if (command.heroId === undefined || command.lane === undefined) {
        return null;
      }
      {
        const squadId = allySquadId(state, command.heroId);
        return squadId === undefined
          ? null
          : {
              type: "use_order",
              order: "emergency_support",
              squadId,
              toLane: command.lane,
            };
      }
    case "set-auto-skill":
      return { type: "set_auto_skill", enabled: command.enabled };
    case "set-speed":
      return { type: "set_speed", speed: command.speed };
    case "set-paused":
      return { type: command.paused ? "pause" : "resume" };
    case "abandon":
      return { type: "abandon" };
    case "debug-victory":
      return { type: "debug_win" };
    case "restart":
      return null;
  }
}
