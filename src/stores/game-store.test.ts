import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HERO_IDS, SHOP_PRODUCT_IDS, createInitialSave } from "@/data";
import {
  SAVE_STORAGE_KEY,
  cancelPendingSave,
} from "@/services/save-service";
import { useGameStore } from "./game-store";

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
    lastRecruitmentResults: [],
    lastRecruitmentBannerId: null,
  });
});

afterEach(() => {
  cancelPendingSave();
});

describe("game store formation", () => {
  it("moves a hero between lanes without creating a duplicate", () => {
    const savedAtBefore = useGameStore.getState().save.lastSavedAt;
    expect(useGameStore.getState().assignHeroToLane("left", HERO_IDS.guanYu)).toBe(true);

    expect(useGameStore.getState().selectedFormation).toEqual({
      left: HERO_IDS.guanYu,
      center: null,
      right: HERO_IDS.zhangFei,
    });
    expect(Object.values(useGameStore.getState().save.formation).filter(Boolean)).toHaveLength(2);
    expect(Date.parse(useGameStore.getState().save.lastSavedAt)).toBeGreaterThan(
      Date.parse(savedAtBefore),
    );
  });

  it("preserves an authoritative cloud timestamp when replacing local state", () => {
    const cloudSave = createInitialSave(new Date("2026-07-18T03:00:00.000Z"));
    cloudSave.player.gold = 88_888;

    useGameStore.getState().replaceSaveFromCloud(cloudSave);

    expect(useGameStore.getState().save.player.gold).toBe(88_888);
    expect(useGameStore.getState().save.lastSavedAt).toBe(cloudSave.lastSavedAt);
  });

  it("rejects heroes that are not owned", () => {
    expect(useGameStore.getState().assignHeroToLane("center", HERO_IDS.zhangJiao)).toBe(false);
    expect(useGameStore.getState().selectedFormation.center).toBe(HERO_IDS.guanYu);
  });

  it("starts a seeded expedition and consumes exactly 10 stamina", () => {
    expect(useGameStore.getState().startExpedition(44_001)).toBe(true);

    const state = useGameStore.getState();
    expect(state.save.player.stamina).toBe(110);
    expect(state.save.currentRun).toMatchObject({
      chapterId: "chapter-1",
      currentStageIndex: 1,
      selectedHeroIds: [HERO_IDS.liuBei, HERO_IDS.guanYu, HERO_IDS.zhangFei],
      rngSeed: 44_001,
      status: "active",
    });
    expect(state.screen).toBe("battle");
  });

  it("uses the debug seed when present and otherwise creates a fresh run seed", () => {
    useGameStore.getState().setDebugSeed(7_777);
    expect(useGameStore.getState().startExpedition()).toBe(true);
    expect(useGameStore.getState().save.currentRun?.rngSeed).toBe(7_777);

    useGameStore.getState().setCurrentRun(undefined);
    useGameStore.getState().setDebugSeed(undefined);
    expect(useGameStore.getState().startExpedition()).toBe(true);
    const firstGeneratedSeed = useGameStore.getState().save.currentRun?.rngSeed;

    useGameStore.getState().setCurrentRun(undefined);
    expect(useGameStore.getState().startExpedition()).toBe(true);
    const secondGeneratedSeed = useGameStore.getState().save.currentRun?.rngSeed;

    expect(firstGeneratedSeed).toEqual(expect.any(Number));
    expect(secondGeneratedSeed).toEqual(expect.any(Number));
    expect(secondGeneratedSeed).not.toBe(firstGeneratedSeed);
  });

  it("routes currency changes through safe spend and grant rules", () => {
    expect(useGameStore.getState().adjustCurrency("gold", -20_001)).toBe(false);
    expect(useGameStore.getState().save.player.gold).toBe(20_000);

    expect(useGameStore.getState().adjustCurrency("gold", 500)).toBe(true);
    expect(useGameStore.getState().save.player.gold).toBe(20_500);
    expect(useGameStore.getState().adjustCurrency("stamina", 30)).toBe(true);
    expect(useGameStore.getState().save.player.stamina).toBe(120);
  });

  it("surfaces storage-unavailable hydration as a user-facing notice", () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    try {
      useGameStore.getState().hydrate();
      expect(useGameStore.getState().saveRecoveryNotice).toContain(
        "브라우저 저장소를 사용할 수 없습니다",
      );
    } finally {
      getItem.mockRestore();
    }
  });

  it("applies elapsed stamina recovery when hydrating a stored save", () => {
    const stored = createInitialSave(new Date("2026-07-16T03:00:00.000Z"));
    stored.player.stamina = 100;
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(stored));
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-16T03:17:00.000Z"));

    try {
      useGameStore.getState().hydrate();
      expect(useGameStore.getState().save.player).toMatchObject({
        stamina: 103,
        lastStaminaAt: "2026-07-16T03:15:00.000Z",
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("commits recruitment rewards, pity, history, and result routing atomically", () => {
    const before = useGameStore.getState().save;

    expect(
      useGameStore.getState().recruit("hero-recruitment", 1, "tickets"),
    ).toEqual({ ok: true });

    const state = useGameStore.getState();
    expect(state.save.player.recruitmentTickets).toBe(
      before.player.recruitmentTickets - 1,
    );
    expect(state.save.bannerPity["hero-recruitment"].totalDraws).toBe(1);
    expect(state.save.tavernState.history).toHaveLength(1);
    expect(state.lastRecruitmentResults).toEqual(
      state.save.tavernState.history.slice(-1),
    );
    expect(state.lastRecruitmentBannerId).toBe("hero-recruitment");
    expect(state.screen).toBe("recruitResult");
  });

  it("does not mutate the save when recruitment payment is insufficient", () => {
    useGameStore.setState((state) => ({
      save: {
        ...state.save,
        player: { ...state.save.player, jade: 0 },
      },
    }));
    const before = useGameStore.getState().save;

    expect(
      useGameStore.getState().recruit("hero-recruitment", 10, "jade"),
    ).toEqual({ ok: false, reason: "insufficient-jade" });
    expect(useGameStore.getState().save).toBe(before);
    expect(useGameStore.getState().screen).toBe("home");
  });

  it("persists shop purchases and period limits with their real rewards", () => {
    const now = new Date(2026, 6, 17, 12, 0, 0);
    const before = useGameStore.getState().save;
    const result = useGameStore.getState().purchaseShopProduct(
      SHOP_PRODUCT_IDS.dailyFreeGift,
      undefined,
      now,
    );

    expect(result.ok).toBe(true);
    const save = useGameStore.getState().save;
    expect(save.player.gold).toBe(before.player.gold + 500);
    expect(save.player.refineStones).toBe(before.player.refineStones + 3);
    expect(save.shopState.purchases[SHOP_PRODUCT_IDS.dailyFreeGift]).toBe(1);
    expect(
      useGameStore.getState().purchaseShopProduct(
        SHOP_PRODUCT_IDS.dailyFreeGift,
        undefined,
        now,
      ),
    ).toMatchObject({ ok: false, reason: "limit-reached" });
  });

  it("applies one free shop refresh before charging the escalating gold cost", () => {
    const now = new Date(2026, 6, 17, 12, 0, 0);
    const initialGold = useGameStore.getState().save.player.gold;

    expect(useGameStore.getState().refreshShop(now)).toMatchObject({
      ok: true,
      free: true,
      paidGold: 0,
    });
    expect(useGameStore.getState().save.player.gold).toBe(initialGold);

    expect(useGameStore.getState().refreshShop(now)).toMatchObject({
      ok: true,
      free: false,
      paidGold: 2_000,
    });
    expect(useGameStore.getState().save.player.gold).toBe(initialGold - 2_000);
  });
});
