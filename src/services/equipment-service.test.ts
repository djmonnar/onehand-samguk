import { describe, expect, it } from "vitest";
import {
  EQUIPMENT_IDS,
  HERO_IDS,
  createInitialSave,
  getEquipmentById,
} from "@/data";
import type { GameSave, OwnedEquipment } from "@/types";
import {
  autoSelectFusionUids,
  enhanceEquipment,
  equipEquipment,
  findFusionIngredients,
  fuseEquipment,
  isExclusiveEffectActive,
  previewEquipmentEnhancement,
  previewEquipmentFusion,
  previewEquipmentSale,
  sellEquipment,
  setEquipmentLocked,
  unequipEquipment,
} from "./equipment-service";

const FIXED_NOW = new Date("2026-07-16T03:00:00.000Z");
const OBTAINED_AT = FIXED_NOW.toISOString();

function equipment(
  uid: string,
  equipmentId: string,
  overrides: Partial<OwnedEquipment> = {},
): OwnedEquipment {
  return {
    uid,
    equipmentId,
    level: 1,
    stars: 1,
    locked: false,
    obtainedAt: OBTAINED_AT,
    ...overrides,
  };
}

function freshSave(): GameSave {
  return createInitialSave(FIXED_NOW);
}

describe("equipment service assignment", () => {
  it("equips, replaces, transfers, and unequips with bidirectional links", () => {
    const initial = freshSave();
    const first = equipEquipment(
      initial,
      HERO_IDS.liuBei,
      "initial-equipment-1",
    );
    expect(first.ok).toBe(true);
    if (!first.ok) {
      return;
    }
    expect(first.save.heroes[HERO_IDS.liuBei].equipped.weaponUid).toBe(
      "initial-equipment-1",
    );
    expect(first.save.equipment[0].equippedToHeroId).toBe(HERO_IDS.liuBei);
    expect(initial.heroes[HERO_IDS.liuBei].equipped.weaponUid).toBeUndefined();

    const replacement = equipEquipment(
      first.save,
      HERO_IDS.liuBei,
      "initial-equipment-2",
    );
    expect(replacement.ok).toBe(true);
    if (!replacement.ok) {
      return;
    }
    expect(replacement.preview.displacedUid).toBe("initial-equipment-1");
    expect(replacement.save.equipment[0].equippedToHeroId).toBeUndefined();
    expect(replacement.save.heroes[HERO_IDS.liuBei].equipped.weaponUid).toBe(
      "initial-equipment-2",
    );

    const transfer = equipEquipment(
      replacement.save,
      HERO_IDS.guanYu,
      "initial-equipment-2",
    );
    expect(transfer.ok).toBe(true);
    if (!transfer.ok) {
      return;
    }
    expect(transfer.save.heroes[HERO_IDS.liuBei].equipped.weaponUid).toBeUndefined();
    expect(transfer.save.heroes[HERO_IDS.guanYu].equipped.weaponUid).toBe(
      "initial-equipment-2",
    );

    const unequipped = unequipEquipment(
      transfer.save,
      HERO_IDS.guanYu,
      "weapon",
    );
    expect(unequipped.ok).toBe(true);
    if (!unequipped.ok) {
      return;
    }
    expect(unequipped.save.heroes[HERO_IDS.guanYu].equipped.weaponUid).toBeUndefined();
    expect(
      unequipped.save.equipment.find(
        (item) => item.uid === "initial-equipment-2",
      )?.equippedToHeroId,
    ).toBeUndefined();
  });

  it("allows any hero to equip an exclusive weapon but only activates its owner bonus", () => {
    const definition = getEquipmentById(EQUIPMENT_IDS.pairedSwords);
    expect(definition).toBeDefined();
    if (definition === undefined) {
      return;
    }
    expect(isExclusiveEffectActive(definition, HERO_IDS.liuBei)).toBe(true);
    expect(isExclusiveEffectActive(definition, HERO_IDS.zhangFei)).toBe(false);

    const save = freshSave();
    save.equipment.push(
      equipment("exclusive-1", EQUIPMENT_IDS.pairedSwords),
    );
    expect(
      equipEquipment(save, HERO_IDS.zhangFei, "exclusive-1"),
    ).toMatchObject({
      ok: true,
      preview: { exclusiveEffectActive: false },
    });
  });
});

describe("equipment service enhancement", () => {
  it("previews and applies cumulative gold and refine stone costs", () => {
    const save = freshSave();
    const before = structuredClone(save);
    const preview = previewEquipmentEnhancement(
      save,
      "initial-equipment-1",
      3,
    );
    expect(preview).toMatchObject({
      ok: true,
      preview: {
        levelBefore: 1,
        levelAfter: 3,
        goldCost: 360,
        refineStonesCost: 2,
        statsBefore: { attack: 14 },
        statsAfter: { attack: 15 },
        canAfford: true,
      },
    });

    const result = enhanceEquipment(save, "initial-equipment-1", 3);
    expect(result).toMatchObject({
      ok: true,
      save: {
        player: { gold: 19_640, refineStones: 28 },
      },
    });
    if (result.ok) {
      expect(
        result.save.equipment.find(
          (item) => item.uid === "initial-equipment-1",
        ),
      ).toMatchObject({ level: 3 });
    }
    expect(save).toEqual(before);
  });

  it("blocks enhancement when materials are insufficient without partial spend", () => {
    const save = freshSave();
    save.player.refineStones = 0;
    const before = structuredClone(save);

    expect(
      enhanceEquipment(save, "initial-equipment-1", 2),
    ).toMatchObject({
      ok: false,
      reason: "insufficient-refine-stones",
    });
    expect(save).toEqual(before);
  });

  it("enforces each equipment definition's maximum level", () => {
    const save = freshSave();
    save.equipment[0].level = 20;

    expect(
      previewEquipmentEnhancement(save, "initial-equipment-1", 21),
    ).toMatchObject({ ok: false, reason: "max-level" });
  });
});

describe("equipment service sale and locking", () => {
  it("prevents locked or equipped items from being sold", () => {
    const save = freshSave();
    const locked = setEquipmentLocked(save, "initial-equipment-1", true);
    expect(locked.ok).toBe(true);
    if (!locked.ok) {
      return;
    }
    expect(
      previewEquipmentSale(locked.save, ["initial-equipment-1"]),
    ).toMatchObject({ ok: false, reason: "equipment-locked" });

    const equipped = equipEquipment(
      save,
      HERO_IDS.liuBei,
      "initial-equipment-1",
    );
    expect(equipped.ok).toBe(true);
    if (!equipped.ok) {
      return;
    }
    expect(
      previewEquipmentSale(equipped.save, ["initial-equipment-1"]),
    ).toMatchObject({ ok: false, reason: "equipment-equipped" });
  });

  it("sells a batch atomically and grants the exact previewed currencies", () => {
    const save = freshSave();
    const before = structuredClone(save);
    const preview = previewEquipmentSale(save, [
      "initial-equipment-1",
      "initial-equipment-4",
    ]);
    expect(preview).toMatchObject({
      ok: true,
      preview: {
        itemCount: 2,
        gold: 360,
        refineStones: 0,
        requiresHighRarityConfirmation: false,
      },
    });

    const result = sellEquipment(save, [
      "initial-equipment-1",
      "initial-equipment-4",
    ]);
    expect(result).toMatchObject({
      ok: true,
      save: { player: { gold: 20_360, refineStones: 30 } },
    });
    if (result.ok) {
      expect(result.save.equipment).toHaveLength(4);
    }
    expect(save).toEqual(before);
  });

  it("requires explicit confirmation to sell epic or legendary equipment", () => {
    const save = freshSave();
    save.equipment.push(equipment("epic-1", EQUIPMENT_IDS.flameBlade));

    expect(sellEquipment(save, ["epic-1"])).toMatchObject({
      ok: false,
      reason: "high-rarity-confirmation-required",
      preview: { requiresHighRarityConfirmation: true },
    });
    expect(
      sellEquipment(save, ["epic-1"], { confirmHighRarity: true }),
    ).toMatchObject({
      ok: true,
      save: { player: { gold: 22_400, refineStones: 36 } },
    });
  });
});

describe("equipment service fusion", () => {
  it("previews confirmation and fuses three matching items into the first UID", () => {
    const save = freshSave();
    save.equipment = [
      equipment("iron-a", EQUIPMENT_IDS.ironSword, { level: 1 }),
      equipment("iron-b", EQUIPMENT_IDS.ironSword, { level: 3 }),
      equipment("iron-c", EQUIPMENT_IDS.ironSword, { level: 2 }),
    ];
    const before = structuredClone(save);

    expect(
      previewEquipmentFusion(save, ["iron-a", "iron-b", "iron-c"]),
    ).toMatchObject({
      ok: true,
      preview: {
        targetUid: "iron-a",
        ingredientUids: ["iron-b", "iron-c"],
        starsBefore: 1,
        starsAfter: 2,
        levelAfter: 3,
      },
    });
    expect(fuseEquipment(save, ["iron-a", "iron-b", "iron-c"])).toMatchObject({
      ok: false,
      reason: "fusion-confirmation-required",
    });

    const result = fuseEquipment(
      save,
      ["iron-a", "iron-b", "iron-c"],
      { confirmed: true },
    );
    expect(result).toMatchObject({
      ok: true,
      save: { equipment: [{ uid: "iron-a", stars: 2, level: 3 }] },
    });
    expect(save).toEqual(before);
  });

  it("excludes locked and equipped items from deterministic auto-selection", () => {
    const save = freshSave();
    save.equipment = [
      equipment("target", EQUIPMENT_IDS.ironSword, { level: 5 }),
      equipment("eligible-high", EQUIPMENT_IDS.ironSword, { level: 4 }),
      equipment("eligible-low", EQUIPMENT_IDS.ironSword, { level: 1 }),
      equipment("locked", EQUIPMENT_IDS.ironSword, { locked: true }),
      equipment("equipped", EQUIPMENT_IDS.ironSword, {
        equippedToHeroId: HERO_IDS.liuBei,
      }),
    ];

    const candidates = findFusionIngredients(save, "target");
    expect(candidates).toMatchObject({
      ok: true,
      preview: [{ uid: "eligible-low" }, { uid: "eligible-high" }],
    });
    expect(autoSelectFusionUids(save, "target")).toEqual({
      ok: true,
      preview: ["target", "eligible-low", "eligible-high"],
    });
  });

  it("rejects duplicate, mismatched, locked, and equipped fusion inputs", () => {
    const save = freshSave();
    save.equipment = [
      equipment("a", EQUIPMENT_IDS.ironSword),
      equipment("b", EQUIPMENT_IDS.ironSword, { stars: 2 }),
      equipment("c", EQUIPMENT_IDS.woodenSpear),
      equipment("locked", EQUIPMENT_IDS.ironSword, { locked: true }),
      equipment("equipped", EQUIPMENT_IDS.ironSword, {
        equippedToHeroId: HERO_IDS.liuBei,
      }),
    ];

    expect(previewEquipmentFusion(save, ["a", "a", "a"])).toMatchObject({
      ok: false,
      reason: "duplicate-uid",
    });
    expect(previewEquipmentFusion(save, ["a", "b", "locked"])).toMatchObject({
      ok: false,
      reason: "equipment-locked",
    });
    expect(previewEquipmentFusion(save, ["a", "b", "equipped"])).toMatchObject({
      ok: false,
      reason: "equipment-equipped",
    });
    expect(previewEquipmentFusion(save, ["a", "b", "c"])).toMatchObject({
      ok: false,
      reason: "different-equipment",
    });
    const sameDefinition = freshSave();
    sameDefinition.equipment = [
      equipment("star-1a", EQUIPMENT_IDS.ironSword),
      equipment("star-1b", EQUIPMENT_IDS.ironSword),
      equipment("star-2", EQUIPMENT_IDS.ironSword, { stars: 2 }),
    ];
    expect(
      previewEquipmentFusion(sameDefinition, [
        "star-1a",
        "star-1b",
        "star-2",
      ]),
    ).toMatchObject({ ok: false, reason: "different-stars" });
  });
});
