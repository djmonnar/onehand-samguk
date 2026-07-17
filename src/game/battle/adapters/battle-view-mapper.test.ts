import { afterEach, describe, expect, it, vi } from "vitest";
import { HERO_IDS } from "@/data/heroes";
import type { SquadState } from "../contracts";
import { BattleEngine } from "../engine/battle-engine";
import { testSetup, testSquad } from "../engine/test-fixtures";
import { toBattleViewSquad } from "./battle-view-mapper";

const SUPPORTED_HEROES = [
  { heroId: HERO_IDS.guanYu, fileName: "guan-yu.png" },
  { heroId: HERO_IDS.liuBei, fileName: "liu-bei.png" },
] as const;

function createEngineSquad(heroId: string): SquadState {
  const squadId = `ally-${heroId}`;
  const state = new BattleEngine(
    testSetup({
      allies: [testSquad(squadId, "ally", "center", { heroId })],
    }),
  ).getSnapshot();
  const squad = state.squads[squadId];
  if (squad === undefined) {
    throw new Error(`Missing test squad: ${squadId}`);
  }
  return squad;
}

describe("battle view mapper", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each(SUPPORTED_HEROES)(
    "maps $heroId to a base-path-aware presentation asset",
    ({ heroId, fileName }) => {
      const engineSquad = createEngineSquad(heroId);

      expect(toBattleViewSquad(engineSquad, "/onehand-samguk")).toMatchObject({
        heroId,
        battleSpriteAsset: `/onehand-samguk/assets/heroes/battle/${fileName}`,
      });
      expect(engineSquad).not.toHaveProperty("battleSpriteAsset");
    },
  );

  it("omits a sprite asset for unsupported heroes so Phaser uses graphics", () => {
    const engineSquad = createEngineSquad(HERO_IDS.zhangFei);
    const viewSquad = toBattleViewSquad(engineSquad, "/onehand-samguk");

    expect(viewSquad.heroId).toBe(HERO_IDS.zhangFei);
    expect(viewSquad).not.toHaveProperty("battleSpriteAsset");
  });

  it("uses NEXT_PUBLIC_BASE_PATH when no explicit mapper base path is provided", () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/deployed-game");

    expect(toBattleViewSquad(createEngineSquad(HERO_IDS.liuBei))).toMatchObject({
      battleSpriteAsset: "/deployed-game/assets/heroes/battle/liu-bei.png",
    });
  });
});
