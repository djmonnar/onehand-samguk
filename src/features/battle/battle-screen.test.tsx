import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInitialSave } from "@/data";
import { cancelPendingSave } from "@/services/save-service";
import { useGameStore } from "@/stores/game-store";
import { BattleScreen } from "./battle-screen";

vi.mock("./battle-canvas", () => ({
  BattleCanvas: () => <div aria-label="테스트 전투 캔버스" />,
}));

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  const save = createInitialSave(new Date("2026-07-16T03:00:00.000Z"));
  useGameStore.setState({
    save,
    hydrated: true,
    saveRecoveryNotice: null,
    screen: "battle",
    selectedFormation: { ...save.formation },
    currentBattleStageId: "chapter-1-stage-1",
    debugMode: false,
  });
});

afterEach(() => {
  cleanup();
  cancelPendingSave();
  window.history.replaceState(null, "", "/");
});

describe("battle screen HUD", () => {
  it("shows three hero skills, command controls, and a working pause menu", async () => {
    const user = userEvent.setup();
    render(<BattleScreen />);

    expect(screen.getByRole("heading", { name: "황건 척후대" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /스킬 .*, 기력/ })).toHaveLength(3);
    expect(screen.getByRole("button", { name: "군령 선택, 남은 군령 2점" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "전투 속도 1배, 누르면 전환" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "전투 일시정지 메뉴" }));
    expect(screen.getByRole("dialog", { name: "전투 일시정지" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "전투 계속" }));
    expect(screen.queryByRole("dialog", { name: "전투 일시정지" })).not.toBeInTheDocument();
  });

  it("reveals battle shortcuts only behind the debug query", async () => {
    const { unmount } = render(<BattleScreen />);
    expect(screen.queryByLabelText("전투 디버그 도구")).not.toBeInTheDocument();
    unmount();

    window.history.replaceState(null, "", "/?debug=1");
    render(<BattleScreen />);
    expect(await screen.findByLabelText("전투 디버그 도구")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "장각 연습" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "즉시 승리" })).toBeInTheDocument();
  });
});
