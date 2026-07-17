import type { SquadState } from "@/game/battle";
import { resolveBattleSpriteAsset } from "../presentation/battle-sprite-registry";
import type { BattleViewSquad, SquadViewState } from "./battle-view";

function viewState(action: SquadState["action"]): SquadViewState {
  if (action === "relocating") {
    return "moving";
  }
  return action;
}

export function toBattleViewSquad(
  squad: SquadState,
  basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "",
): BattleViewSquad {
  const battleSpriteAsset = resolveBattleSpriteAsset(squad.heroId, basePath);
  return {
    id: squad.id,
    ...(squad.heroId === undefined ? {} : { heroId: squad.heroId }),
    ...(battleSpriteAsset === undefined ? {} : { battleSpriteAsset }),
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
