import { describe, expect, it } from "vitest";
import { BattleEngine } from "../engine/battle-engine";
import { testSetup, testSquad } from "../engine/test-fixtures";
import { engineCommand } from "./engine-command";

describe("phaser battle adapter commands", () => {
  it("forwards a selected skill lane to the deterministic engine", () => {
    const state = new BattleEngine(
      testSetup({
        allies: [
          testSquad("ally-zhou-yu", "ally", "center", {
            heroId: "zhou-yu",
            activeSkillId: "linked-fire-stratagem",
          }),
        ],
      }),
    ).getSnapshot();

    expect(
      engineCommand(state, {
        type: "use-skill",
        heroId: "zhou-yu",
        lane: "right",
      }),
    ).toEqual({
      type: "cast_skill",
      squadId: "ally-zhou-yu",
      targetLane: "right",
    });
  });
});
