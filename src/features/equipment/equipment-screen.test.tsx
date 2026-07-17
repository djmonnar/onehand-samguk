import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  EQUIPMENT_IDS,
  createHighLevelDebugSave,
  createInitialSave,
} from "@/data";
import { useGameStore } from "@/stores/game-store";
import type { OwnedEquipment } from "@/types";
import {
  EquipmentScreen,
  filterAndSortEquipment,
  getBulkSaleCandidateUids,
  type EquipmentFilterState,
} from "./equipment-screen";

const FIXED_NOW = new Date("2026-07-17T00:00:00.000Z");

const ALL_FILTERS: EquipmentFilterState = {
  slot: "all",
  rarity: "all",
  equipped: "all",
  exclusive: "all",
};

function setTestSave(save = createInitialSave(FIXED_NOW)) {
  useGameStore.setState({
    save,
    hydrated: true,
    screen: "equipment",
    selectedFormation: { ...save.formation },
  });
  return save;
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

beforeEach(() => {
  setTestSave();
});

describe("equipment inventory helpers", () => {
  it("filters exclusive and equipped items and supports every sort key", () => {
    const save = createHighLevelDebugSave(101, FIXED_NOW);
    save.equipment[0] = {
      ...save.equipment[0],
      equippedToHeroId: "liu-bei",
    };

    const equipped = filterAndSortEquipment(
      save,
      { ...ALL_FILTERS, equipped: "equipped" },
      "level",
    );
    expect(equipped.map(({ item }) => item.uid)).toEqual([
      save.equipment[0].uid,
    ]);

    const exclusive = filterAndSortEquipment(
      save,
      { ...ALL_FILTERS, exclusive: "exclusive" },
      "rarity",
    );
    expect(exclusive).toHaveLength(3);
    expect(exclusive.every(({ definition }) => definition.exclusiveHeroId !== undefined)).toBe(true);

    for (const sortKey of ["rarity", "stars", "level", "obtained"] as const) {
      expect(filterAndSortEquipment(save, ALL_FILTERS, sortKey)).toHaveLength(
        save.equipment.length,
      );
    }
  });

  it("selects only common or advanced, unlocked, unequipped items for bulk sale", () => {
    const save = createInitialSave(FIXED_NOW);
    save.equipment[0] = { ...save.equipment[0], locked: true };
    save.equipment[1] = {
      ...save.equipment[1],
      equippedToHeroId: "liu-bei",
    };

    expect(getBulkSaleCandidateUids(save)).toEqual(
      save.equipment.slice(2).map((item) => item.uid),
    );
  });
});

describe("EquipmentScreen", () => {
  it("equips and unequips the selected item through the persisted store actions", () => {
    render(<EquipmentScreen />);

    fireEvent.click(screen.getByRole("button", { name: "장착" }));
    const dialog = screen.getByRole("dialog", { name: /철검 장착/ });
    fireEvent.click(within(dialog).getByRole("button", { name: /유비/ }));

    expect(useGameStore.getState().save.equipment[0].equippedToHeroId).toBe("liu-bei");
    expect(useGameStore.getState().save.heroes["liu-bei"].equipped.weaponUid).toBe(
      "initial-equipment-1",
    );

    fireEvent.click(screen.getByRole("button", { name: "장착 해제" }));
    expect(useGameStore.getState().save.equipment[0].equippedToHeroId).toBeUndefined();
    expect(useGameStore.getState().save.heroes["liu-bei"].equipped.weaponUid).toBeUndefined();
  });

  it("previews and executes the low-rarity bulk sale", () => {
    render(<EquipmentScreen />);

    fireEvent.click(
      screen.getByRole("button", { name: "저등급 일괄 판매 (6)" }),
    );
    const dialog = screen.getByRole("dialog", { name: "6개 판매 확인" });
    expect(within(dialog).getByText("+1,080")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "판매 확정" }));

    expect(useGameStore.getState().save.equipment).toHaveLength(0);
    expect(screen.getByRole("status")).toHaveTextContent("6개 판매 완료");
  });

  it("requires an explicit hero-plus confirmation before selling an epic item", () => {
    const save = createInitialSave(FIXED_NOW);
    const epic: OwnedEquipment = {
      uid: "epic-sale-target",
      equipmentId: EQUIPMENT_IDS.flameBlade,
      level: 1,
      stars: 1,
      locked: false,
      obtainedAt: FIXED_NOW.toISOString(),
    };
    save.equipment = [...save.equipment, epic];
    setTestSave(save);
    render(<EquipmentScreen />);

    fireEvent.click(screen.getByRole("button", { name: /화염도/ }));
    fireEvent.click(screen.getByRole("button", { name: "판매 미리보기" }));

    const dialog = screen.getByRole("dialog", { name: "1개 판매 확인" });
    expect(within(dialog).getByText(/영웅 등급 이상의 무구/)).toBeInTheDocument();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "영웅+ 판매 확정" }),
    );
    expect(
      useGameStore.getState().save.equipment.some((item) => item.uid === epic.uid),
    ).toBe(false);
  });

  it("auto-selects two valid copies and fuses three items after irreversible confirmation", () => {
    const save = createInitialSave(FIXED_NOW);
    const target = save.equipment[0];
    save.equipment = [
      target,
      { ...target, uid: "iron-copy-a", obtainedAt: "2026-07-17T00:00:01.000Z" },
      { ...target, uid: "iron-copy-b", obtainedAt: "2026-07-17T00:00:02.000Z" },
      ...save.equipment.slice(1),
    ];
    setTestSave(save);
    render(<EquipmentScreen />);

    fireEvent.click(screen.getByRole("button", { name: "3개 자동 합성" }));
    const dialog = screen.getByRole("dialog", { name: "3개 합성 확인" });
    expect(within(dialog).getByText(/되돌릴 수 없습니다/)).toBeInTheDocument();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "되돌릴 수 없음 · 합성" }),
    );

    const result = useGameStore.getState().save.equipment;
    expect(result.find((item) => item.uid === target.uid)?.stars).toBe(2);
    expect(result.some((item) => item.uid === "iron-copy-a")).toBe(false);
    expect(result.some((item) => item.uid === "iron-copy-b")).toBe(false);
  });
});
