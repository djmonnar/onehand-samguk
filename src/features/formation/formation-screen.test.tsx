import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createInitialSave, HERO_IDS } from "@/data";
import { cancelPendingSave } from "@/services/save-service";
import { useGameStore } from "@/stores/game-store";
import { FormationScreen } from "./formation-screen";

beforeEach(() => {
  localStorage.clear();
  const save = createInitialSave(new Date("2026-07-16T03:00:00.000Z"));
  useGameStore.setState({
    save,
    hydrated: true,
    saveRecoveryNotice: null,
    screen: "formation",
    selectedFormation: { ...save.formation },
    currentBattleStageId: "chapter-1-stage-1",
    debugMode: false,
  });
});

afterEach(() => {
  cleanup();
  cancelPendingSave();
});

describe("formation screen", () => {
  it("moves a tapped hero to the selected lane without duplicating it", async () => {
    const user = userEvent.setup();
    render(<FormationScreen />);

    await user.click(screen.getByRole("button", { name: /좌군 슬롯 선택/ }));
    await user.click(screen.getByRole("button", { name: /관우, 기병, 좌군에 배치/ }));

    expect(useGameStore.getState().selectedFormation).toEqual({
      left: HERO_IDS.guanYu,
      center: null,
      right: HERO_IDS.zhangFei,
    });
    expect(screen.getByText("관우을(를) 좌군에 배치했습니다.")).toBeInTheDocument();
  });

  it("accepts an HTML drag-and-drop assignment", () => {
    render(<FormationScreen />);
    const data = new Map<string, string>();
    const dataTransfer = {
      effectAllowed: "none",
      setData: (type: string, value: string) => data.set(type, value),
      getData: (type: string) => data.get(type) ?? "",
    };
    const heroCard = screen.getByRole("button", { name: /유비, 보병, 좌군에 배치/ });
    const rightSlot = screen.getByRole("button", { name: /우군 슬롯 선택/ }).parentElement;

    fireEvent.dragStart(heroCard, { dataTransfer });
    expect(rightSlot).not.toBeNull();
    fireEvent.drop(rightSlot as HTMLElement, { dataTransfer });

    expect(useGameStore.getState().selectedFormation).toEqual({
      left: null,
      center: HERO_IDS.guanYu,
      right: HERO_IDS.liuBei,
    });
  });

  it("starts an expedition only with three assigned heroes", async () => {
    const user = userEvent.setup();
    render(<FormationScreen />);

    await user.click(screen.getByRole("button", { name: "전투 시작 · 체력 10" }));

    expect(useGameStore.getState().screen).toBe("battle");
    expect(useGameStore.getState().save.player.stamina).toBe(110);
    expect(useGameStore.getState().save.currentRun?.selectedHeroIds).toHaveLength(3);
  });
});
