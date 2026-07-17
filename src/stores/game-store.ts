"use client";

import { create } from "zustand";
import {
  HIGH_LEVEL_DEBUG_SEED,
  createHighLevelDebugSave,
  createInitialSave,
  getStageById,
} from "@/data";
import { gameSaveSchema } from "@/schemas";
import { grant, recoverStamina, spend } from "@/services/economy-service";
import {
  abandonExpedition as abandonExpeditionTransition,
  getExpeditionStageId,
  resolveExpeditionBattle,
  selectExpeditionBoon,
  startExpedition as startExpeditionTransition,
} from "@/services/expedition-service";
import {
  enhanceEquipment,
  equipEquipment,
  fuseEquipment,
  sellEquipment,
  setEquipmentLocked,
  unequipEquipmentByUid,
} from "@/services/equipment-service";
import {
  levelUpHero as levelUpHeroProgression,
  promoteHero as promoteHeroProgression,
  upgradeActiveSkill,
} from "@/services/progression-service";
import {
  executeRecruitment,
  type RecruitmentCount,
  type RecruitmentFailureReason,
  type RecruitmentPayment,
} from "@/services/recruitment-service";
import {
  purchaseShopProduct as purchaseShopProductTransition,
  refreshShop as refreshShopTransition,
  syncShopForDate,
  type ShopPurchaseTransaction,
  type ShopRefreshTransaction,
} from "@/services/shop-service";
import {
  flushPendingSave,
  loadSaveWithReport,
  registerBackgroundSave,
  resetSave as clearStoredSave,
  scheduleSave,
} from "@/services/save-service";
import type {
  AppScreen,
  BattleResultSummary,
  CurrencyId,
  Formation,
  GameSave,
  Lane,
  RecruitmentHistoryEntry,
  RunState,
} from "@/types";

const DEFAULT_BATTLE_STAGE_ID = "chapter-1-stage-1";
const STORAGE_UNAVAILABLE_NOTICE =
  "브라우저 저장소를 사용할 수 없습니다. 현재 진행은 브라우저를 닫으면 사라질 수 있습니다.";

let generatedSeedNonce = 0;
let lastGeneratedSeed: number | undefined;

export interface GameStoreState {
  save: GameSave;
  hydrated: boolean;
  saveRecoveryNotice: string | null;
  screen: AppScreen;
  selectedFormation: Formation;
  currentBattleStageId: string;
  debugMode: boolean;
  lastRecruitmentResults: RecruitmentHistoryEntry[];
  lastRecruitmentBannerId: string | null;
}

export type RecruitmentActionResult =
  | { ok: true }
  | { ok: false; reason: RecruitmentFailureReason };

export interface GameStoreActions {
  hydrate: () => void;
  setScreen: (screen: AppScreen) => void;
  assignHeroToLane: (lane: Lane, heroId: string) => boolean;
  removeHeroFromLane: (lane: Lane) => void;
  setBattleStage: (stageId: string) => boolean;
  updateSave: (updater: (current: Readonly<GameSave>) => GameSave) => void;
  replaceSaveFromCloud: (cloudSave: GameSave) => void;
  setCurrentRun: (run: RunState | undefined) => void;
  startExpedition: (seed?: number) => boolean;
  recordBattleResult: (result: BattleResultSummary) => void;
  selectBoon: (boonId: string) => boolean;
  continueExpedition: () => boolean;
  abandonExpedition: () => boolean;
  acknowledgeHeroReveal: () => void;
  levelUpHero: (heroId: string, targetLevel: number) => boolean;
  promoteHero: (heroId: string) => boolean;
  upgradeHeroSkill: (heroId: string) => boolean;
  equipItem: (heroId: string, uid: string) => boolean;
  unequipItem: (uid: string) => boolean;
  enhanceItem: (uid: string, targetLevel: number) => boolean;
  setItemLocked: (uid: string, locked: boolean) => boolean;
  sellItems: (uids: readonly string[], confirmHighRarity?: boolean) => boolean;
  fuseItems: (uids: readonly string[]) => boolean;
  recruit: (
    bannerId: string,
    count: RecruitmentCount,
    payment: RecruitmentPayment,
  ) => RecruitmentActionResult;
  syncShop: (now?: Date) => boolean;
  refreshShop: (now?: Date) => ShopRefreshTransaction;
  purchaseShopProduct: (
    productId: string,
    selectedHeroId?: string,
    now?: Date,
  ) => ShopPurchaseTransaction;
  adjustCurrency: (currency: CurrencyId, delta: number) => boolean;
  setDebugMode: (enabled: boolean) => void;
  setDebugSeed: (seed: number | undefined) => void;
  loadHighLevelDebugSave: (seed?: number) => void;
  resetGame: () => void;
  flushSave: () => boolean;
}

export type GameStore = GameStoreState & GameStoreActions;

let removeBackgroundListener: (() => void) | undefined;

function createExpeditionSeed(): number {
  generatedSeedNonce = (generatedSeedNonce + 1) >>> 0;
  let entropy = Date.now() >>> 0;
  try {
    if (typeof globalThis.crypto !== "undefined") {
      const values = new Uint32Array(1);
      globalThis.crypto.getRandomValues(values);
      entropy ^= values[0];
    }
  } catch {
    // Date and the monotonic nonce still provide a fresh local run seed.
  }

  let seed = (entropy + Math.imul(generatedSeedNonce, 0x9e3779b9)) >>> 0;
  if (seed === lastGeneratedSeed) {
    seed = (seed + 1) >>> 0;
  }
  lastGeneratedSeed = seed;
  return seed;
}

function reportSaveCompletion(saved: boolean): void {
  const currentNotice = useGameStore.getState().saveRecoveryNotice;
  if (!saved) {
    useGameStore.setState({ saveRecoveryNotice: STORAGE_UNAVAILABLE_NOTICE });
  } else if (currentNotice === STORAGE_UNAVAILABLE_NOTICE) {
    useGameStore.setState({ saveRecoveryNotice: null });
  }
}

function queueSave(save: GameSave): void {
  scheduleSave(save, undefined, undefined, reportSaveCompletion);
}

function stampedSave(save: GameSave): GameSave {
  return gameSaveSchema.parse({
    ...save,
    lastSavedAt: new Date().toISOString(),
  });
}

function recoveryMessage(issue: ReturnType<typeof loadSaveWithReport>["issue"]): string | null {
  if (issue === "backup-recovered") {
    return "저장 데이터가 손상되어 마지막 정상 백업으로 복구했습니다.";
  }
  if (issue === "primary-corrupt") {
    return "저장 데이터를 읽을 수 없어 새 게임 상태로 초기화했습니다.";
  }
  if (issue === "storage-unavailable") {
    return STORAGE_UNAVAILABLE_NOTICE;
  }
  return null;
}

function stageIdFromSave(save: GameSave): string {
  return getExpeditionStageId(save) ?? DEFAULT_BATTLE_STAGE_ID;
}

function screenFromSave(save: GameSave): AppScreen {
  if (save.pendingHeroReveal !== undefined) {
    return "heroReveal";
  }
  if (
    save.currentRun?.status === "active" &&
    save.currentRun.phase === "boon"
  ) {
    return "boon";
  }
  return "home";
}

export const useGameStore = create<GameStore>((set, get) => ({
  save: createInitialSave(),
  hydrated: false,
  saveRecoveryNotice: null,
  screen: "home",
  selectedFormation: { ...createInitialSave().formation },
  currentBattleStageId: DEFAULT_BATTLE_STAGE_ID,
  debugMode: false,
  lastRecruitmentResults: [],
  lastRecruitmentBannerId: null,

  hydrate: () => {
    const loaded = loadSaveWithReport();
    const recovery = recoverStamina(loaded.save.player);
    const save = recovery.changed
      ? stampedSave({ ...loaded.save, player: recovery.player })
      : loaded.save;
    set({
      save,
      hydrated: true,
      saveRecoveryNotice: recoveryMessage(loaded.issue),
      selectedFormation: { ...save.formation },
      currentBattleStageId: stageIdFromSave(save),
      screen: screenFromSave(save),
      lastRecruitmentResults: [],
      lastRecruitmentBannerId: null,
    });

    if (recovery.changed) {
      queueSave(save);
    }

    if (removeBackgroundListener === undefined) {
      removeBackgroundListener = registerBackgroundSave(
        () => get().save,
        reportSaveCompletion,
      );
    }
  },

  setScreen: (screen) => set({ screen }),

  assignHeroToLane: (lane, heroId) => {
    const state = get();
    if (state.save.heroes[heroId] === undefined) {
      return false;
    }

    const formation: Formation = { ...state.selectedFormation };
    for (const candidateLane of ["left", "center", "right"] as const) {
      if (formation[candidateLane] === heroId) {
        formation[candidateLane] = null;
      }
    }
    formation[lane] = heroId;

    const save = stampedSave({
      ...state.save,
      formation,
    });
    set({ save, selectedFormation: formation });
    queueSave(save);
    return true;
  },

  removeHeroFromLane: (lane) => {
    const state = get();
    const formation: Formation = {
      ...state.selectedFormation,
      [lane]: null,
    };
    const save = stampedSave({ ...state.save, formation });
    set({ save, selectedFormation: formation });
    queueSave(save);
  },

  setBattleStage: (stageId) => {
    if (getStageById(stageId) === undefined) {
      return false;
    }
    set({ currentBattleStageId: stageId });
    return true;
  },

  updateSave: (updater) => {
    const save = stampedSave(updater(get().save));
    set({
      save,
      selectedFormation: { ...save.formation },
      currentBattleStageId: stageIdFromSave(save),
    });
    queueSave(save);
  },

  replaceSaveFromCloud: (cloudSave) => {
    const parsed = gameSaveSchema.parse(cloudSave);
    const recovery = recoverStamina(parsed.player);
    const save = recovery.changed
      ? stampedSave({ ...parsed, player: recovery.player })
      : parsed;
    set({
      save,
      selectedFormation: { ...save.formation },
      currentBattleStageId: stageIdFromSave(save),
      screen: screenFromSave(save),
      lastRecruitmentResults: [],
      lastRecruitmentBannerId: null,
    });
    queueSave(save);
  },

  setCurrentRun: (run) => {
    const state = get();
    const nextSave = { ...state.save };
    if (run === undefined) {
      delete nextSave.currentRun;
    } else {
      nextSave.currentRun = run;
    }
    const save = stampedSave(nextSave);
    set({ save, currentBattleStageId: stageIdFromSave(save) });
    queueSave(save);
  },

  startExpedition: (seed) => {
    const state = get();
    const transition = startExpeditionTransition(
      { ...state.save, formation: { ...state.selectedFormation } },
      seed ?? state.save.debugRngSeed ?? createExpeditionSeed(),
    );
    if (!transition.applied) {
      return false;
    }
    const save = transition.save;
    set({
      save,
      screen: "battle",
      currentBattleStageId: transition.stageId,
    });
    queueSave(save);
    return true;
  },

  recordBattleResult: (result) => {
    const transition = resolveExpeditionBattle(get().save, {
      outcome: result.outcome,
      stageId: result.stageId,
      elapsedMs: result.elapsedMs,
      defeatedEnemyIds: result.defeatedEnemyIds,
    });
    if (!transition.applied) {
      return;
    }
    const save = transition.save;
    set({ save, screen: "result" });
    queueSave(save);
  },

  selectBoon: (boonId) => {
    const transition = selectExpeditionBoon(get().save, boonId);
    if (!transition.applied) {
      return false;
    }
    set({
      save: transition.save,
      currentBattleStageId: transition.nextStageId,
      screen: "boon",
    });
    queueSave(transition.save);
    return true;
  },

  continueExpedition: () => {
    const state = get();
    const run = state.save.currentRun;
    if (run?.status !== "active") {
      return false;
    }
    if (run.phase === "boon") {
      set({ screen: "boon" });
      return true;
    }
    set({
      screen: "battle",
      currentBattleStageId: stageIdFromSave(state.save),
    });
    return true;
  },

  abandonExpedition: () => {
    const transition = abandonExpeditionTransition(get().save);
    if (!transition.applied) {
      return false;
    }
    set({
      save: transition.save,
      currentBattleStageId: DEFAULT_BATTLE_STAGE_ID,
      screen: "home",
    });
    queueSave(transition.save);
    return true;
  },

  acknowledgeHeroReveal: () => {
    const state = get();
    const candidate = { ...state.save };
    delete candidate.pendingHeroReveal;
    if (candidate.currentRun?.status === "won") {
      delete candidate.currentRun;
    }
    const save = gameSaveSchema.parse({
      ...candidate,
      lastSavedAt: new Date().toISOString(),
    });
    set({ save, screen: "home", currentBattleStageId: DEFAULT_BATTLE_STAGE_ID });
    queueSave(save);
  },

  levelUpHero: (heroId, targetLevel) => {
    const result = levelUpHeroProgression(get().save, heroId, targetLevel);
    if (!result.ok) return false;
    const save = stampedSave(result.save);
    set({ save });
    queueSave(save);
    return true;
  },

  promoteHero: (heroId) => {
    const result = promoteHeroProgression(get().save, heroId);
    if (!result.ok) return false;
    const save = stampedSave(result.save);
    set({ save });
    queueSave(save);
    return true;
  },

  upgradeHeroSkill: (heroId) => {
    const result = upgradeActiveSkill(get().save, heroId);
    if (!result.ok) return false;
    const save = stampedSave(result.save);
    set({ save });
    queueSave(save);
    return true;
  },

  equipItem: (heroId, uid) => {
    const result = equipEquipment(get().save, heroId, uid);
    if (!result.ok) return false;
    const save = stampedSave(result.save);
    set({ save });
    queueSave(save);
    return true;
  },

  unequipItem: (uid) => {
    const result = unequipEquipmentByUid(get().save, uid);
    if (!result.ok) return false;
    const save = stampedSave(result.save);
    set({ save });
    queueSave(save);
    return true;
  },

  enhanceItem: (uid, targetLevel) => {
    const result = enhanceEquipment(get().save, uid, targetLevel);
    if (!result.ok) return false;
    const save = stampedSave(result.save);
    set({ save });
    queueSave(save);
    return true;
  },

  setItemLocked: (uid, locked) => {
    const result = setEquipmentLocked(get().save, uid, locked);
    if (!result.ok) return false;
    const save = stampedSave(result.save);
    set({ save });
    queueSave(save);
    return true;
  },

  sellItems: (uids, confirmHighRarity = false) => {
    const result = sellEquipment(get().save, uids, { confirmHighRarity });
    if (!result.ok) return false;
    const save = stampedSave(result.save);
    set({ save });
    queueSave(save);
    return true;
  },

  fuseItems: (uids) => {
    const result = fuseEquipment(get().save, uids, { confirmed: true });
    if (!result.ok) return false;
    const save = stampedSave(result.save);
    set({ save });
    queueSave(save);
    return true;
  },

  recruit: (bannerId, count, payment) => {
    const result = executeRecruitment(get().save, {
      bannerId,
      count,
      payment,
    });
    if (!result.ok) {
      return { ok: false, reason: result.reason };
    }

    const save = stampedSave(result.nextSave);
    set({
      save,
      screen: "recruitResult",
      lastRecruitmentResults: result.results,
      lastRecruitmentBannerId: bannerId,
    });
    queueSave(save);
    return { ok: true };
  },

  syncShop: (now) => {
    const current = get().save;
    const next = syncShopForDate(current, now);
    if (JSON.stringify(next.shopState) === JSON.stringify(current.shopState)) {
      return false;
    }
    const save = stampedSave(next);
    set({ save });
    queueSave(save);
    return true;
  },

  refreshShop: (now) => {
    const result = refreshShopTransition(get().save, now);
    if (!result.ok) {
      return result;
    }
    const save = stampedSave(result.nextSave);
    set({ save });
    queueSave(save);
    return { ...result, nextSave: save };
  },

  purchaseShopProduct: (productId, selectedHeroId, now) => {
    const result = purchaseShopProductTransition(
      get().save,
      {
        productId,
        ...(selectedHeroId === undefined ? {} : { selectedHeroId }),
      },
      { now },
    );
    if (!result.ok) {
      return result;
    }
    const save = stampedSave(result.nextSave);
    set({ save });
    queueSave(save);
    return { ...result, nextSave: save };
  },

  adjustCurrency: (currency, delta) => {
    if (!Number.isSafeInteger(delta)) {
      return false;
    }

    const state = get();
    const amount = Math.abs(delta);
    const player = delta < 0
      ? spend(state.save.player, { currency, amount })
      : grant(state.save.player, { currency, amount });
    if (player === null) {
      return false;
    }

    const save = stampedSave({ ...state.save, player });
    set({ save });
    queueSave(save);
    return true;
  },

  setDebugMode: (debugMode) => set({ debugMode }),

  setDebugSeed: (seed) => {
    const nextSave = { ...get().save };
    if (seed === undefined) {
      delete nextSave.debugRngSeed;
    } else if (Number.isInteger(seed)) {
      nextSave.debugRngSeed = seed;
    } else {
      return;
    }
    const save = stampedSave(nextSave);
    set({ save });
    queueSave(save);
  },

  loadHighLevelDebugSave: (seed = HIGH_LEVEL_DEBUG_SEED) => {
    const save = createHighLevelDebugSave(seed);
    set({
      save,
      selectedFormation: { ...save.formation },
      currentBattleStageId: DEFAULT_BATTLE_STAGE_ID,
      screen: "home",
      debugMode: true,
      lastRecruitmentResults: [],
      lastRecruitmentBannerId: null,
    });
    queueSave(save);
  },

  resetGame: () => {
    clearStoredSave();
    const save = createInitialSave();
    set({
      save,
      selectedFormation: { ...save.formation },
      currentBattleStageId: DEFAULT_BATTLE_STAGE_ID,
      screen: "home",
      saveRecoveryNotice: null,
      hydrated: true,
      lastRecruitmentResults: [],
      lastRecruitmentBannerId: null,
    });
    queueSave(save);
  },

  flushSave: flushPendingSave,
}));

export const gameStore = useGameStore;
