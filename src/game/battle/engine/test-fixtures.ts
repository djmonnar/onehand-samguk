import type { BattleStats, Lane, TroopType } from "@/types";
import type {
  BattleSetup,
  BattleTeam,
  SquadBlueprint,
} from "../contracts";

export function testStats(
  overrides: Partial<BattleStats> = {},
): BattleStats {
  return {
    maxHp: 10_000,
    attack: 10,
    defense: 0,
    attackIntervalMs: 1_000,
    range: 1_000,
    moveSpeed: 50,
    critRate: 0,
    critDamage: 1.5,
    skillPower: 1,
    ...overrides,
  };
}

export function testSquad(
  id: string,
  team: BattleTeam,
  lane: Lane,
  options: {
    name?: string;
    troopType?: TroopType;
    stats?: Partial<BattleStats>;
    heroId?: string;
    activeSkillId?: string;
    activeSkillLevel?: number;
    isBoss?: boolean;
  } = {},
): SquadBlueprint {
  return {
    id,
    name: options.name ?? id,
    team,
    lane,
    troopType: options.troopType ?? "infantry",
    stats: testStats(options.stats),
    ...(options.heroId === undefined ? {} : { heroId: options.heroId }),
    ...(options.activeSkillId === undefined
      ? {}
      : { activeSkillId: options.activeSkillId }),
    ...(options.activeSkillLevel === undefined
      ? {}
      : { activeSkillLevel: options.activeSkillLevel }),
    ...(options.isBoss === undefined ? {} : { isBoss: options.isBoss }),
  };
}

export function testSetup(options: {
  allies?: SquadBlueprint[];
  enemies?: SquadBlueprint[];
  seed?: number;
  timeLimitMs?: number;
  autoSkill?: boolean;
  debug?: boolean;
  bossSquadId?: string;
  activeBoonIds?: string[];
} = {}): BattleSetup {
  const allies =
    options.allies ?? [testSquad("ally-left", "ally", "left")];
  const enemies =
    options.enemies ?? [testSquad("enemy-left", "enemy", "left")];
  return {
    stageId: options.bossSquadId === undefined ? "test-stage" : "test-boss",
    stageType: options.bossSquadId === undefined ? "normal" : "boss",
    timeLimitMs: options.timeLimitMs ?? 120_000,
    seed: options.seed ?? 41,
    autoSkill: options.autoSkill ?? false,
    debug: options.debug ?? false,
    activeBoonIds: options.activeBoonIds ?? [],
    allies,
    enemies,
    ...(options.bossSquadId === undefined
      ? {}
      : { bossSquadId: options.bossSquadId }),
  };
}
