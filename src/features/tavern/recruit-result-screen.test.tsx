import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EQUIPMENT_IDS,
  HERO_IDS,
  createInitialSave,
} from "@/data";
import { cancelPendingSave } from "@/services/save-service";
import { useGameStore } from "@/stores/game-store";
import type { RecruitmentHistoryEntry } from "@/types";
import { RecruitResultScreen } from "./recruit-result-screen";

const FIXED_NOW = new Date("2026-07-17T00:00:00.000Z");
const originalSetItemLocked = useGameStore.getState().setItemLocked;

const HERO_RESULT: RecruitmentHistoryEntry = {
  id: "recruit-hero-recruitment-1",
  bannerId: "hero-recruitment",
  obtainedAt: FIXED_NOW.toISOString(),
  kind: "hero",
  definitionId: HERO_IDS.liuBei,
  rarity: "epic",
  isNew: false,
  isFeatured: true,
  convertedShards: 40,
  guarantee: "featured",
};

const EQUIPMENT_RESULT: RecruitmentHistoryEntry = {
  id: "recruit-hero-recruitment-2",
  bannerId: "hero-recruitment",
  obtainedAt: FIXED_NOW.toISOString(),
  kind: "equipment",
  definitionId: EQUIPMENT_IDS.greenDragonBlade,
  rarity: "legendary",
  isNew: true,
  isFeatured: false,
  convertedShards: 0,
  equipmentUid: "tavern-result-equipment",
  guarantee: "legendary",
};

function setResultState(results: RecruitmentHistoryEntry[] = [HERO_RESULT, EQUIPMENT_RESULT]) {
  const save = createInitialSave(FIXED_NOW);
  save.settings = {
    ...save.settings,
    skipRecruitAnimation: true,
  };
  save.equipment = [
    ...save.equipment,
    {
      uid: "tavern-result-equipment",
      equipmentId: EQUIPMENT_IDS.greenDragonBlade,
      level: 1,
      stars: 1,
      locked: false,
      obtainedAt: FIXED_NOW.toISOString(),
    },
  ];

  useGameStore.setState({
    save,
    hydrated: true,
    screen: "recruitResult",
    selectedFormation: { ...save.formation },
    lastRecruitmentResults: results,
    lastRecruitmentBannerId: results[0]?.bannerId ?? null,
    setItemLocked: originalSetItemLocked,
  });
}

beforeEach(() => {
  window.localStorage.clear();
  setResultState();
});

afterEach(() => {
  cleanup();
  cancelPendingSave();
  useGameStore.setState({ setItemLocked: originalSetItemLocked });
});

describe("RecruitResultScreen", () => {
  it("shows names and every persisted recruitment result marker", () => {
    render(<RecruitResultScreen />);

    expect(screen.getByRole("heading", { name: "등용 결과" })).toBeInTheDocument();
    expect(screen.getByRole("article", { name: /유비/ })).toHaveTextContent(
      "영웅장수유비중복 · 조각 +40픽업픽업 확정",
    );
    expect(screen.getByRole("article", { name: /청룡언월도/ })).toHaveTextContent(
      "전설무구청룡언월도신규전설 보장",
    );
    expect(screen.getByRole("status", { name: "" })).toHaveTextContent("2 / 2 공개");
  });

  it("toggles a recruited equipment lock through its persisted uid", async () => {
    const setItemLocked = vi.fn(() => true);
    useGameStore.setState({ setItemLocked });
    const user = userEvent.setup();
    render(<RecruitResultScreen />);

    await user.click(screen.getByRole("button", { name: "청룡언월도 잠금" }));

    expect(setItemLocked).toHaveBeenCalledWith("tavern-result-equipment", true);
    expect(screen.getByText("청룡언월도 잠금을 설정했습니다.")).toBeInTheDocument();
  });

  it("offers safe navigation when no result batch exists", async () => {
    setResultState([]);
    const user = userEvent.setup();
    render(<RecruitResultScreen />);

    expect(
      screen.getByRole("heading", { name: "등용 결과가 없습니다" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "선술집으로" }));
    expect(useGameStore.getState().screen).toBe("tavern");
  });
});
