import { describe, expect, it } from "vitest";
import { HERO_IDS, createInitialSave, getEquipmentById } from "@/data";
import type { GameSave } from "@/types";
import { gameSaveSchema } from "./game-save-schema";

const FIXED_NOW = new Date("2026-07-16T03:00:00.000Z");

function freshSave(): GameSave {
  return structuredClone(createInitialSave(FIXED_NOW));
}

describe("game save reference integrity", () => {
  it("accepts a consistent bidirectional equipment assignment", () => {
    const save = freshSave();
    const weapon = save.equipment.find(
      (item) => getEquipmentById(item.equipmentId)?.slot === "weapon",
    );
    expect(weapon).toBeDefined();
    if (weapon === undefined) {
      return;
    }

    weapon.equippedToHeroId = HERO_IDS.liuBei;
    save.heroes[HERO_IDS.liuBei].equipped.weaponUid = weapon.uid;

    expect(() => gameSaveSchema.parse(save)).not.toThrow();
  });

  it("rejects formation and run heroes that are not owned", () => {
    const save = freshSave();
    save.formation.left = HERO_IDS.zhangJiao;
    save.currentRun = {
      chapterId: "chapter-1",
      currentStageIndex: 1,
      selectedHeroIds: [HERO_IDS.liuBei, HERO_IDS.guanYu, HERO_IDS.zhangJiao],
      selectedBoonIds: [],
      pendingBoonIds: [],
      earnedRewards: [],
      rngSeed: 44,
      phase: "battle",
      status: "active",
    };

    const result = gameSaveSchema.safeParse(save);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.path.join("."))).toEqual(
        expect.arrayContaining(["formation.left", "currentRun.selectedHeroIds.2"]),
      );
    }
  });

  it("rejects wrong slots, duplicate use, and one-way equipment links", () => {
    const save = freshSave();
    const armor = save.equipment.find(
      (item) => getEquipmentById(item.equipmentId)?.slot === "armor",
    );
    expect(armor).toBeDefined();
    if (armor === undefined) {
      return;
    }

    armor.equippedToHeroId = HERO_IDS.liuBei;
    save.heroes[HERO_IDS.liuBei].equipped.weaponUid = armor.uid;
    save.heroes[HERO_IDS.guanYu].equipped.armorUid = armor.uid;

    const result = gameSaveSchema.safeParse(save);
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.issues.map((issue) => issue.message);
      expect(messages).toEqual(expect.arrayContaining([
        "Equipment must use the armor slot",
        expect.stringContaining("already equipped"),
      ]));
    }
  });

  it("rejects an inventory-side assignment without the matching hero slot", () => {
    const save = freshSave();
    save.equipment[0].equippedToHeroId = HERO_IDS.liuBei;

    expect(() => gameSaveSchema.parse(save)).toThrow(
      "Hero and equipment assignment links must be bidirectional",
    );
  });
});
