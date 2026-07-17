import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createInitialSave } from "@/data";
import { cancelPendingSave } from "@/services/save-service";
import { useGameStore } from "@/stores/game-store";
import { HomeScreen } from "./home-screen";

beforeEach(() => {
  localStorage.clear();
  const save = createInitialSave(new Date("2026-07-16T03:00:00.000Z"));
  useGameStore.setState({
    save,
    hydrated: true,
    saveRecoveryNotice: null,
    screen: "home",
    selectedFormation: { ...save.formation },
    currentBattleStageId: "chapter-1-stage-1",
    debugMode: false,
  });
});

afterEach(() => {
  window.history.replaceState(null, "", "/");
  cleanup();
  cancelPendingSave();
});

describe("home screen", () => {
  it("shows real resources and only the implemented primary menus", () => {
    render(<HomeScreen />);

    expect(screen.getByText("주공")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "금화 20,000" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "옥패 2,000" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "체력 120/120" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "관우, 충의의 칼날" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /메뉴$/ })).toHaveLength(4);
    expect(screen.queryByRole("button", { name: "순위 메뉴" })).not.toBeInTheDocument();
  });

  it("opens implemented menus and connects the battle call to formation", async () => {
    const user = userEvent.setup();
    render(<HomeScreen />);

    await user.click(screen.getByRole("button", { name: "장수 메뉴" }));
    expect(useGameStore.getState().screen).toBe("heroes");
    useGameStore.setState({ screen: "home" });

    await user.click(screen.getByRole("button", { name: "선술집 메뉴" }));
    expect(useGameStore.getState().screen).toBe("tavern");
    useGameStore.setState({ screen: "home" });

    await user.click(screen.getByRole("button", { name: "전투 시작을 위한 편성" }));
    expect(useGameStore.getState().screen).toBe("formation");
  });

  it("exposes deterministic debug save tools only behind the debug query", async () => {
    window.history.replaceState(null, "", "/?debug=1");
    const user = userEvent.setup();
    render(<HomeScreen />);

    await user.click(screen.getByRole("button", { name: "개발 도구 열기" }));
    expect(screen.getByRole("dialog", { name: "개발·테스트 도구" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "전투 seed 고정" }));
    expect(useGameStore.getState().save.debugRngSeed).toBe(0x1a2b3c4d);
    await user.click(screen.getByRole("button", { name: "고레벨 저장 불러오기" }));
    expect(useGameStore.getState().save.player.level).toBeGreaterThan(1);
    await user.click(screen.getByRole("button", { name: "JSON 내보내기" }));
    expect(
      (screen.getByRole("textbox", { name: "저장 JSON" }) as HTMLTextAreaElement).value,
    ).toContain('"saveVersion"');
  });
});
