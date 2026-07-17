import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HERO_IDS,
  SHOP_PRODUCT_IDS,
  createHighLevelDebugSave,
  createInitialSave,
} from "@/data";
import { cancelPendingSave } from "@/services/save-service";
import { getLocalDateKey } from "@/services/shop-service";
import { useGameStore } from "@/stores/game-store";
import type { GameSave } from "@/types";
import { ShopScreen } from "./shop-screen";

const FIXED_NOW = new Date(2026, 6, 17, 12, 0, 0);

function loadShop(
  save: GameSave,
  offerIds: readonly string[] = [
    SHOP_PRODUCT_IDS.dailyFreeGift,
    SHOP_PRODUCT_IDS.refineStone50,
    SHOP_PRODUCT_IDS.heroShardSelector,
  ],
) {
  const prepared: GameSave = {
    ...save,
    shopState: {
      ...save.shopState,
      localDate: getLocalDateKey(FIXED_NOW),
      purchases: {},
      purchasePeriods: {},
      refreshCount: 0,
      freeRefreshUsed: false,
      offerIds: [...offerIds],
    },
  };

  useGameStore.setState({
    save: prepared,
    hydrated: true,
    saveRecoveryNotice: null,
    screen: "shop",
    selectedFormation: { ...prepared.formation },
    currentBattleStageId: "chapter-1-stage-1",
    debugMode: false,
  });

  return prepared;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(FIXED_NOW);
  localStorage.clear();
  loadShop(createInitialSave(FIXED_NOW));
});

afterEach(() => {
  cleanup();
  cancelPendingSave();
  localStorage.clear();
  vi.useRealTimers();
});

describe("shop screen", () => {
  it("shows real tab offers and persists the daily free gift rewards and limit", async () => {
    const user = userEvent.setup();
    const initial = useGameStore.getState().save;
    render(<ShopScreen />);

    const tabs = screen.getByRole("navigation", { name: "상점 분류" });
    expect(within(tabs).getAllByRole("button")).toHaveLength(4);
    expect(screen.getByText("일일 무료 선물")).toBeInTheDocument();

    await user.click(within(tabs).getByRole("button", { name: "일반" }));
    expect(screen.getByText("정련석 50개")).toBeInTheDocument();

    await user.click(within(tabs).getByRole("button", { name: "추천" }));
    await user.click(screen.getByRole("button", { name: "무료 받기" }));

    const dialog = screen.getByRole("dialog", { name: "일일 무료 선물" });
    expect(within(dialog).getByText("금화 500")).toBeInTheDocument();
    expect(within(dialog).getByText("정련석 3")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "구매 확정" }));

    const purchased = useGameStore.getState().save;
    expect(purchased.player.gold).toBe(initial.player.gold + 500);
    expect(purchased.player.refineStones).toBe(initial.player.refineStones + 3);
    expect(purchased.shopState.purchases[SHOP_PRODUCT_IDS.dailyFreeGift]).toBe(1);
    expect(screen.getByRole("button", { name: "품절" })).toBeDisabled();
    expect(screen.getByText("일일 0/1")).toBeInTheDocument();
  });

  it("adds selector-box shards to the chosen owned hero", async () => {
    const user = userEvent.setup();
    const save = createHighLevelDebugSave(42, FIXED_NOW);
    save.heroes[HERO_IDS.guanYu] = {
      ...save.heroes[HERO_IDS.guanYu],
      shards: 7,
    };
    loadShop(save, [
      SHOP_PRODUCT_IDS.dailyFreeGift,
      SHOP_PRODUCT_IDS.heroShardSelector,
    ]);
    render(<ShopScreen />);

    await user.click(screen.getByRole("button", { name: "패키지" }));
    await user.click(screen.getByRole("button", { name: "전혼 160" }));

    const dialog = screen.getByRole("dialog", { name: "장수 조각 선택 상자" });
    const selector = within(dialog).getByLabelText("조각을 받을 장수");
    await user.selectOptions(selector, HERO_IDS.guanYu);
    await user.click(within(dialog).getByRole("button", { name: "구매 확정" }));

    const purchased = useGameStore.getState().save;
    expect(purchased.heroes[HERO_IDS.guanYu].shards).toBe(27);
    expect(purchased.player.souls).toBe(save.player.souls - 160);
    expect(purchased.shopState.purchases[SHOP_PRODUCT_IDS.heroShardSelector]).toBe(1);
    expect(screen.getByRole("status")).toHaveTextContent("관우 조각 20개 획득");
    expect(screen.getByRole("button", { name: "품절" })).toBeDisabled();
  });

  it("uses the daily free refresh and exposes the next paid refresh cost", async () => {
    const user = userEvent.setup();
    const initialGold = useGameStore.getState().save.player.gold;
    render(<ShopScreen />);

    await user.click(screen.getByRole("button", { name: /오늘 1회 무료/ }));
    const dialog = screen.getByRole("dialog", { name: "진열을 새로 구성할까요?" });
    expect(within(dialog).getByText("오늘 첫 갱신 무료")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "갱신 확정" }));

    const refreshed = useGameStore.getState().save;
    expect(refreshed.shopState.freeRefreshUsed).toBe(true);
    expect(refreshed.shopState.refreshCount).toBe(1);
    expect(refreshed.player.gold).toBe(initialGold);
    expect(screen.getByRole("status")).toHaveTextContent("무료로 상품을 새로 진열");
    expect(screen.getByRole("button", { name: /금화 2,000/ })).toBeInTheDocument();
  });

  it("explains stamina capacity failure without consuming jade", async () => {
    const user = userEvent.setup();
    const save = loadShop(createInitialSave(FIXED_NOW), [
      SHOP_PRODUCT_IDS.dailyFreeGift,
      SHOP_PRODUCT_IDS.stamina30,
    ]);
    render(<ShopScreen />);

    await user.click(screen.getByRole("button", { name: "재화" }));
    await user.click(screen.getByRole("button", { name: "옥패 60" }));
    const dialog = screen.getByRole("dialog", { name: "군량 30" });
    await user.click(within(dialog).getByRole("button", { name: "구매 확정" }));

    expect(screen.getByRole("status")).toHaveTextContent(
      "체력 상한까지 남은 공간이 부족합니다. 필요 공간 30 / 남은 공간 0",
    );
    expect(useGameStore.getState().save.player.jade).toBe(save.player.jade);
    expect(useGameStore.getState().save.player.stamina).toBe(save.player.stamina);
    expect(dialog).toBeInTheDocument();
  });
});
