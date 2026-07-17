import { describe, expect, it } from "vitest";
import {
  EQUIPMENT_IDS,
  HERO_IDS,
  createHighLevelDebugSave,
  createInitialSave,
} from "@/data";
import { enhanceEquipment, equipEquipment } from "./equipment-service";
import {
  calculateOwnedHeroBattleStats,
  resolveOwnedEquipmentEffects,
} from "./combat-stats-service";

const NOW = new Date("2026-07-17T03:00:00.000Z");

describe("shared combat stat resolution", () => {
  it("feeds equipment level and star growth into the same hero stats used by battle", () => {
    const save = createInitialSave(NOW);
    const uid = save.equipment.find(
      (item) => item.equipmentId === EQUIPMENT_IDS.ironSword,
    )!.uid;
    const equipped = equipEquipment(save, HERO_IDS.liuBei, uid);
    expect(equipped.ok).toBe(true);
    if (!equipped.ok) return;
    const before = calculateOwnedHeroBattleStats(equipped.save, HERO_IDS.liuBei)!;
    const enhanced = enhanceEquipment(equipped.save, uid, 5);
    expect(enhanced.ok).toBe(true);
    if (!enhanced.ok) return;
    const after = calculateOwnedHeroBattleStats(enhanced.save, HERO_IDS.liuBei)!;
    expect(after.attack).toBeGreaterThan(before.attack);

    const starred = {
      ...enhanced.save,
      equipment: enhanced.save.equipment.map((item) =>
        item.uid === uid ? { ...item, stars: 2 } : item,
      ),
    };
    expect(calculateOwnedHeroBattleStats(starred, HERO_IDS.liuBei)!.attack).toBeGreaterThan(
      after.attack,
    );
  });

  it("activates exclusive effects only for the designated hero", () => {
    const save = createHighLevelDebugSave(77, NOW);
    const paired = save.equipment.find(
      (item) => item.equipmentId === EQUIPMENT_IDS.pairedSwords,
    )!;
    const liuBei = equipEquipment(save, HERO_IDS.liuBei, paired.uid);
    expect(liuBei.ok).toBe(true);
    if (!liuBei.ok) return;
    expect(resolveOwnedEquipmentEffects(liuBei.save, HERO_IDS.liuBei).map((effect) => effect.id)).toContain(
      "benevolent-resolve-exclusive",
    );

    const guanYu = equipEquipment(save, HERO_IDS.guanYu, paired.uid);
    expect(guanYu.ok).toBe(true);
    if (!guanYu.ok) return;
    expect(resolveOwnedEquipmentEffects(guanYu.save, HERO_IDS.guanYu).map((effect) => effect.id)).not.toContain(
      "benevolent-resolve-exclusive",
    );
    expect(resolveOwnedEquipmentEffects(guanYu.save, HERO_IDS.guanYu).map((effect) => effect.id)).toContain(
      "healing-power-up",
    );
  });
});
