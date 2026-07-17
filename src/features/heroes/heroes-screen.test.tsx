import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  HERO_IDS,
  createHighLevelDebugSave,
  createInitialSave,
} from "@/data";
import { cancelPendingSave } from "@/services/save-service";
import { useGameStore } from "@/stores/game-store";
import { HeroesScreen } from "./heroes-screen";

function loadSave(save: ReturnType<typeof createInitialSave>) {
  useGameStore.setState({
    save,
    hydrated: true,
    saveRecoveryNotice: null,
    screen: "heroes",
    selectedFormation: { ...save.formation },
    currentBattleStageId: "chapter-1-stage-1",
    debugMode: false,
  });
}

beforeEach(() => {
  localStorage.clear();
  loadSave(createHighLevelDebugSave(42, new Date("2026-07-17T03:00:00.000Z")));
});

afterEach(() => {
  cleanup();
  cancelPendingSave();
});

describe("heroes screen", () => {
  it("filters the owned roster by faction", async () => {
    const user = userEvent.setup();
    render(<HeroesScreen />);

    await user.selectOptions(screen.getByLabelText("세력 필터"), "qun");

    expect(screen.getByRole("button", { name: "장각 상세 보기" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "배원소 상세 보기" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "유비 상세 보기" })).not.toBeInTheDocument();
    expect(screen.getByText("2/10")).toBeInTheDocument();
  });

  it("previews and applies a level-up through the real store action", async () => {
    const user = userEvent.setup();
    render(<HeroesScreen />);

    await user.click(screen.getByRole("button", { name: "Lv.33 레벨업" }));

    expect(useGameStore.getState().save.heroes[HERO_IDS.liuBei]?.level).toBe(33);
    expect(screen.getByRole("status")).toHaveTextContent("Lv.33 달성");
  });

  it("keeps save data unchanged and explains a missing-material failure", async () => {
    const user = userEvent.setup();
    const save = createInitialSave(new Date("2026-07-17T03:00:00.000Z"));
    loadSave(save);
    render(<HeroesScreen />);

    await user.click(screen.getByRole("button", { name: "Lv.2 레벨업" }));

    expect(useGameStore.getState().save.heroes[HERO_IDS.liuBei]?.level).toBe(1);
    expect(screen.getByRole("status")).toHaveTextContent("경험서");
    expect(screen.getByRole("status")).toHaveTextContent("부족");
  });
});
