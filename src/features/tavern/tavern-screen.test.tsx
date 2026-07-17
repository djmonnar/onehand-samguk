import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHighLevelDebugSave } from "@/data";
import { cancelPendingSave } from "@/services/save-service";
import { useGameStore, type RecruitmentActionResult } from "@/stores/game-store";
import { TavernScreen } from "./tavern-screen";

const recruit = vi.fn<
  (bannerId: string, count: 1 | 10, payment: "tickets" | "jade") => RecruitmentActionResult
>();

function loadTavern() {
  const save = createHighLevelDebugSave(42, new Date("2026-07-17T03:00:00.000Z"));
  useGameStore.setState({
    save,
    hydrated: true,
    saveRecoveryNotice: null,
    screen: "tavern",
    selectedFormation: { ...save.formation },
    currentBattleStageId: "chapter-1-stage-1",
    debugMode: false,
    recruit,
  });
}

beforeEach(() => {
  localStorage.clear();
  recruit.mockReset();
  recruit.mockReturnValue({ ok: true });
  loadTavern();
});

afterEach(() => {
  cleanup();
  cancelPendingSave();
});

describe("tavern screen", () => {
  it("switches among all three banners and shows their featured targets", async () => {
    const user = userEvent.setup();
    render(<TavernScreen />);

    expect(screen.getAllByRole("tab")).toHaveLength(3);
    expect(screen.getByText("조운")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /신병이기/ }));

    expect(screen.getByRole("tab", { name: /신병이기/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("청룡언월도")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /천하 인연/ }));

    expect(screen.getByText("조운")).toBeInTheDocument();
    expect(screen.getByText("청룡언월도")).toBeInTheDocument();
  });

  it("prefers tickets in the confirmation dialog and calls the real store contract", async () => {
    const user = userEvent.setup();
    render(<TavernScreen />);

    await user.click(screen.getByRole("button", { name: /10회 등용/ }));

    const dialog = screen.getByRole("dialog", { name: "10회 등용 결제 확인" });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /등용권/ })).toBeChecked();

    await user.click(screen.getByRole("button", { name: "등용 확정" }));

    expect(recruit).toHaveBeenCalledWith("hero-recruitment", 10, "tickets");
  });

  it("allows jade payment and exposes type-separated probability details", async () => {
    const user = userEvent.setup();
    render(<TavernScreen />);

    await user.click(screen.getByRole("tab", { name: /천하 인연/ }));
    await user.click(screen.getByRole("button", { name: "확률 상세" }));

    expect(screen.getByRole("dialog", { name: "천하 인연 확률 상세" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "장수 등용 확률" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "무구 획득 확률" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "천하 인연 확률 상세 닫기" }));
    await user.click(screen.getByRole("button", { name: /1회 등용/ }));
    await user.click(screen.getByRole("radio", { name: /옥패/ }));
    await user.click(screen.getByRole("button", { name: "등용 확정" }));

    expect(recruit).toHaveBeenCalledWith("mixed-recruitment", 1, "jade");
  });

  it("persists the recruit-animation preference", async () => {
    const user = userEvent.setup();
    render(<TavernScreen />);

    await user.click(
      screen.getByRole("button", { name: "등용 연출 건너뛰기 OFF" }),
    );

    expect(useGameStore.getState().save.settings.skipRecruitAnimation).toBe(true);
    expect(
      screen.getByRole("button", { name: "등용 연출 건너뛰기 ON" }),
    ).toHaveAttribute("aria-pressed", "true");
  });
});
