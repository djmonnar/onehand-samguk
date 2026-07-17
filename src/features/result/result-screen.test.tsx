import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createInitialSave, EQUIPMENT_IDS, HERO_IDS } from "@/data";
import { cancelPendingSave } from "@/services/save-service";
import { useGameStore } from "@/stores/game-store";
import type { BattleResultSummary } from "@/types";
import { ResultScreen } from "./result-screen";

function setResult(result: BattleResultSummary | undefined): void {
  const save = createInitialSave(new Date("2026-07-16T03:00:00.000Z"));
  if (result !== undefined) {
    save.lastBattleResult = result;
  }

  useGameStore.setState({
    save,
    hydrated: true,
    saveRecoveryNotice: null,
    screen: "result",
    selectedFormation: { ...save.formation },
    currentBattleStageId: "chapter-1-stage-1",
    debugMode: false,
  });
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  cancelPendingSave();
});

describe("result screen", () => {
  it("shows a victory summary and resolves every reward kind to a Korean label", async () => {
    setResult({
      outcome: "victory",
      stageId: "chapter-1-stage-1",
      elapsedMs: 65_900,
      defeatedEnemyIds: ["enemy-left", "enemy-center", "enemy-right"],
      rewards: [
        { kind: "currency", currency: "gold", amount: 1_250 },
        { kind: "item", itemId: "hero-exp-book", amount: 3 },
        { kind: "hero", heroId: HERO_IDS.liuBei, amount: 1 },
        { kind: "equipment", equipmentId: EQUIPMENT_IDS.ironSword, amount: 1 },
      ],
    });
    const current = useGameStore.getState().save;
    useGameStore.setState({
      save: {
        ...current,
        currentRun: {
          chapterId: "chapter-1",
          currentStageIndex: 1,
          selectedHeroIds: Object.values(current.formation) as string[],
          selectedBoonIds: [],
          pendingBoonIds: [
            "archer-attack-up",
            "opening-energy",
            "critical-rate-up",
          ],
          earnedRewards: [],
          rngSeed: 77,
          phase: "boon",
          status: "active",
        },
      },
    });
    const user = userEvent.setup();

    render(<ResultScreen />);

    expect(screen.getByRole("heading", { name: "전투 승리" })).toBeInTheDocument();
    expect(screen.getByText("1전 · 황건 척후대")).toBeInTheDocument();
    expect(screen.getByText("1분 05초")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "획득 보상" })).toHaveTextContent(
      "금화×1,250영웅 경험서×3유비×1철검×1",
    );

    const enhancementButton = screen.getByRole("button", { name: "강화 선택" });
    expect(enhancementButton).toBeEnabled();
    await user.click(enhancementButton);
    expect(useGameStore.getState().screen).toBe("boon");

    useGameStore.setState({ screen: "result" });
    await user.click(screen.getByRole("button", { name: "메인으로" }));
    expect(useGameStore.getState().screen).toBe("home");
  });

  it("sends a defeated expedition back to new expedition preparation", async () => {
    setResult({
      outcome: "defeat",
      stageId: "chapter-1-stage-3",
      elapsedMs: 9_900,
      defeatedEnemyIds: ["enemy-left"],
      rewards: [],
    });
    const user = userEvent.setup();

    render(<ResultScreen />);

    expect(screen.getByRole("heading", { name: "전투 패배" })).toBeInTheDocument();
    expect(screen.getByText("3전 · 폐촌 구원")).toBeInTheDocument();
    expect(screen.getByText("9초")).toBeInTheDocument();
    expect(screen.getByText("획득한 보상이 없습니다.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "새 원정 준비" }));
    expect(useGameStore.getState().screen).toBe("formation");
  });

  it("offers a safe route home when no battle result exists", async () => {
    setResult(undefined);
    const user = userEvent.setup();

    render(<ResultScreen />);

    expect(
      screen.getByRole("heading", { name: "전투 기록을 찾을 수 없습니다" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "메인으로" }));
    expect(useGameStore.getState().screen).toBe("home");
  });
});
