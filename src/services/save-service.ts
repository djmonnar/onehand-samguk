import { CURRENT_SAVE_VERSION, createInitialSave } from "@/data/initial-save";
import { gameSaveSchema } from "@/schemas";
import type {
  BannerPityState,
  GameSave,
  SaveLoadResult,
} from "@/types";

export const SAVE_STORAGE_KEY = "onehand-samguk-save-v1";
export const SAVE_BACKUP_KEY = `${SAVE_STORAGE_KEY}.backup`;
export const SAVE_CORRUPT_KEY = `${SAVE_STORAGE_KEY}.corrupt`;
export const DEFAULT_SAVE_DEBOUNCE_MS = 250;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface PendingSave {
  save: GameSave;
  storage: StorageLike | null;
  onComplete?: SaveCompletion;
}

export type SaveCompletion = (saved: boolean) => void;

type StorageReadResult =
  | { ok: true; value: string | null }
  | { ok: false };

let pendingTimer: ReturnType<typeof setTimeout> | undefined;
let pendingSave: PendingSave | undefined;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function defaultStorage(): StorageLike | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function safeGetItem(storage: StorageLike, key: string): StorageReadResult {
  try {
    return { ok: true, value: storage.getItem(key) };
  } catch {
    return { ok: false };
  }
}

function safeSetItem(storage: StorageLike, key: string, value: string): boolean {
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function safeRemoveItem(storage: StorageLike, key: string): boolean {
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function notifySaveCompletion(
  onComplete: SaveCompletion | undefined,
  saved: boolean,
): void {
  try {
    onComplete?.(saved);
  } catch {
    // Persistence must never crash because a status observer failed.
  }
}

function normalizePity(
  value: unknown,
  defaults: Record<string, BannerPityState>,
): Record<string, BannerPityState> {
  const rawPity = asRecord(value);
  const result: Record<string, BannerPityState> = { ...defaults };

  for (const [bannerId, pityValue] of Object.entries(rawPity)) {
    if (typeof pityValue === "number" && Number.isInteger(pityValue) && pityValue >= 0) {
      result[bannerId] = {
        drawsSinceLegendary: pityValue,
        drawsSinceRare: pityValue % 10,
        featuredGuaranteed: false,
        totalDraws: pityValue,
      };
      continue;
    }

    if (isRecord(pityValue)) {
      result[bannerId] = {
        drawsSinceLegendary:
          typeof pityValue.drawsSinceLegendary === "number"
            ? pityValue.drawsSinceLegendary
            : 0,
        drawsSinceRare:
          typeof pityValue.drawsSinceRare === "number" ? pityValue.drawsSinceRare : 0,
        featuredGuaranteed:
          typeof pityValue.featuredGuaranteed === "boolean"
            ? pityValue.featuredGuaranteed
            : false,
        totalDraws:
          typeof pityValue.totalDraws === "number"
            ? pityValue.totalDraws
            : typeof pityValue.drawsSinceLegendary === "number"
              ? pityValue.drawsSinceLegendary
              : 0,
      };
    }
  }

  return result;
}

function normalizeRun(value: unknown): GameSave["currentRun"] {
  if (!isRecord(value)) {
    return undefined;
  }

  const status = value.status === "won" || value.status === "lost"
    ? value.status
    : "active";
  const selectedBoonIds = status === "active" && Array.isArray(value.selectedBoonIds)
    ? value.selectedBoonIds
    : [];

  return {
    chapterId: typeof value.chapterId === "string" ? value.chapterId : "chapter-1",
    currentStageIndex:
      typeof value.currentStageIndex === "number" ? value.currentStageIndex : 1,
    selectedHeroIds: Array.isArray(value.selectedHeroIds)
      ? value.selectedHeroIds
      : [],
    selectedBoonIds: selectedBoonIds.filter(
      (boonId): boonId is string => typeof boonId === "string",
    ),
    pendingBoonIds: [],
    earnedRewards: Array.isArray(value.earnedRewards) ? value.earnedRewards : [],
    rngSeed: typeof value.rngSeed === "number" ? value.rngSeed : 0,
    phase: "battle",
    status,
  };
}

export function migrateSave(input: unknown, now = new Date()): GameSave {
  if (!isRecord(input)) {
    throw new Error("Save data must be an object");
  }

  const rawVersion = input.saveVersion;
  const version = typeof rawVersion === "number" ? rawVersion : 1;

  if (!Number.isInteger(version) || version < 1) {
    throw new Error("Invalid save version");
  }
  if (version > CURRENT_SAVE_VERSION) {
    throw new Error(`Unsupported future save version: ${version}`);
  }
  if (version === CURRENT_SAVE_VERSION) {
    return gameSaveSchema.parse(input);
  }

  const defaults = createInitialSave(now);
  const rawPlayer = asRecord(input.player);
  const rawShop = asRecord(input.shopState);
  const rawTavern = asRecord(input.tavernState);
  const rawSettings = asRecord(input.settings);
  const candidate = {
    ...defaults,
    ...input,
    saveVersion: CURRENT_SAVE_VERSION,
    player: {
      ...defaults.player,
      ...rawPlayer,
      lastStaminaAt:
        typeof rawPlayer.lastStaminaAt === "string"
          ? rawPlayer.lastStaminaAt
          : defaults.player.lastStaminaAt,
    },
    heroes: isRecord(input.heroes) ? input.heroes : defaults.heroes,
    equipment: Array.isArray(input.equipment) ? input.equipment : defaults.equipment,
    items: isRecord(input.items) ? input.items : defaults.items,
    formation: isRecord(input.formation) ? input.formation : defaults.formation,
    unlockedHeroIds: Array.isArray(input.unlockedHeroIds)
      ? input.unlockedHeroIds
      : defaults.unlockedHeroIds,
    tavernPoolHeroIds: Array.isArray(input.tavernPoolHeroIds)
      ? input.tavernPoolHeroIds
      : defaults.tavernPoolHeroIds,
    clearedStageIds: Array.isArray(input.clearedStageIds)
      ? input.clearedStageIds
      : defaults.clearedStageIds,
    unlockedChapterIds: Array.isArray(input.unlockedChapterIds)
      ? input.unlockedChapterIds
      : defaults.unlockedChapterIds,
    currentRun: normalizeRun(input.currentRun),
    bannerPity: normalizePity(input.bannerPity, defaults.bannerPity),
    tavernState: {
      ...defaults.tavernState,
      ...rawTavern,
      history: Array.isArray(rawTavern.history) ? rawTavern.history : [],
    },
    shopState: {
      ...defaults.shopState,
      ...rawShop,
      purchases: isRecord(rawShop.purchases)
        ? rawShop.purchases
        : defaults.shopState.purchases,
      purchasePeriods: isRecord(rawShop.purchasePeriods)
        ? rawShop.purchasePeriods
        : defaults.shopState.purchasePeriods,
      offerIds: Array.isArray(rawShop.offerIds)
        ? rawShop.offerIds
        : defaults.shopState.offerIds,
    },
    settings: {
      ...defaults.settings,
      ...rawSettings,
    },
    lastSavedAt:
      typeof input.lastSavedAt === "string" ? input.lastSavedAt : now.toISOString(),
  };

  return gameSaveSchema.parse(candidate);
}

function parseStoredSave(raw: string, now: Date): GameSave {
  return migrateSave(JSON.parse(raw) as unknown, now);
}

export function loadSaveWithReport(
  storage: StorageLike | null = defaultStorage(),
  now = new Date(),
): SaveLoadResult {
  if (storage === null) {
    return {
      save: createInitialSave(now),
      source: "initial",
      issue: "storage-unavailable",
    };
  }

  const primaryRead = safeGetItem(storage, SAVE_STORAGE_KEY);
  if (!primaryRead.ok) {
    return {
      save: createInitialSave(now),
      source: "initial",
      issue: "storage-unavailable",
    };
  }

  const primary = primaryRead.value;
  let storageUnavailable = false;
  let foundCorruptData = false;
  if (primary !== null) {
    try {
      const parsed = JSON.parse(primary) as unknown;
      const save = migrateSave(parsed, now);
      const storedVersion = isRecord(parsed) ? parsed.saveVersion : undefined;
      if (
        save.saveVersion !== storedVersion &&
        !safeSetItem(storage, SAVE_STORAGE_KEY, JSON.stringify(save))
      ) {
        storageUnavailable = true;
      }
      return {
        save,
        source: "primary",
        ...(storageUnavailable ? { issue: "storage-unavailable" as const } : {}),
      };
    } catch {
      foundCorruptData = true;
      if (!safeSetItem(storage, SAVE_CORRUPT_KEY, primary)) {
        storageUnavailable = true;
      }
    }
  }

  const backupRead = safeGetItem(storage, SAVE_BACKUP_KEY);
  if (!backupRead.ok) {
    return {
      save: createInitialSave(now),
      source: "initial",
      issue: "storage-unavailable",
    };
  }

  const backup = backupRead.value;
  if (backup !== null) {
    try {
      const save = parseStoredSave(backup, now);
      if (!safeSetItem(storage, SAVE_STORAGE_KEY, JSON.stringify(save))) {
        storageUnavailable = true;
      }
      return {
        save,
        source: "backup",
        issue: storageUnavailable ? "storage-unavailable" : "backup-recovered",
      };
    } catch {
      foundCorruptData = true;
    }
  }

  return {
    save: createInitialSave(now),
    source: "initial",
    ...(storageUnavailable
      ? { issue: "storage-unavailable" as const }
      : foundCorruptData
        ? { issue: "primary-corrupt" as const }
        : {}),
  };
}

export function loadSave(
  storage: StorageLike | null = defaultStorage(),
  now = new Date(),
): GameSave {
  return loadSaveWithReport(storage, now).save;
}

export function saveGame(
  save: GameSave,
  storage: StorageLike | null = defaultStorage(),
  now = new Date(),
): boolean {
  if (storage === null) {
    return false;
  }

  const validated = gameSaveSchema.parse({
    ...save,
    saveVersion: CURRENT_SAVE_VERSION,
    lastSavedAt: now.toISOString(),
  });
  const existingRead = safeGetItem(storage, SAVE_STORAGE_KEY);
  if (!existingRead.ok) {
    return false;
  }
  const existing = existingRead.value;

  if (existing !== null) {
    try {
      parseStoredSave(existing, now);
      safeSetItem(storage, SAVE_BACKUP_KEY, existing);
    } catch {
      safeSetItem(storage, SAVE_CORRUPT_KEY, existing);
    }
  }

  return safeSetItem(storage, SAVE_STORAGE_KEY, JSON.stringify(validated));
}

export function scheduleSave(
  save: GameSave,
  delayMs = DEFAULT_SAVE_DEBOUNCE_MS,
  storage: StorageLike | null = defaultStorage(),
  onComplete?: SaveCompletion,
): void {
  pendingSave = {
    save: gameSaveSchema.parse(save),
    storage,
    onComplete,
  };

  if (pendingTimer !== undefined) {
    clearTimeout(pendingTimer);
  }

  pendingTimer = setTimeout(() => {
    const queued = pendingSave;
    pendingTimer = undefined;
    pendingSave = undefined;
    if (queued !== undefined) {
      const saved = saveGame(queued.save, queued.storage);
      notifySaveCompletion(queued.onComplete, saved);
    }
  }, delayMs);
}

export function flushPendingSave(): boolean {
  if (pendingTimer !== undefined) {
    clearTimeout(pendingTimer);
  }
  pendingTimer = undefined;

  const queued = pendingSave;
  pendingSave = undefined;
  if (queued === undefined) {
    return false;
  }
  const saved = saveGame(queued.save, queued.storage);
  notifySaveCompletion(queued.onComplete, saved);
  return saved;
}

export function cancelPendingSave(): void {
  if (pendingTimer !== undefined) {
    clearTimeout(pendingTimer);
  }
  pendingTimer = undefined;
  pendingSave = undefined;
}

export function resetSave(storage: StorageLike | null = defaultStorage()): void {
  cancelPendingSave();
  if (storage === null) {
    return;
  }
  safeRemoveItem(storage, SAVE_STORAGE_KEY);
  safeRemoveItem(storage, SAVE_BACKUP_KEY);
  safeRemoveItem(storage, SAVE_CORRUPT_KEY);
}

export function exportSaveJson(save: GameSave): string {
  return JSON.stringify(gameSaveSchema.parse(save), null, 2);
}

export function importSaveJson(json: string, now = new Date()): GameSave {
  return migrateSave(JSON.parse(json) as unknown, now);
}

export function registerBackgroundSave(
  getSave: () => GameSave,
  onComplete?: SaveCompletion,
): () => void {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return () => undefined;
  }

  const handleVisibilityChange = () => {
    if (document.visibilityState === "hidden") {
      scheduleSave(getSave(), 0, defaultStorage(), onComplete);
      flushPendingSave();
    }
  };
  const handlePageHide = () => {
    scheduleSave(getSave(), 0, defaultStorage(), onComplete);
    flushPendingSave();
  };

  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("pagehide", handlePageHide);

  return () => {
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    window.removeEventListener("pagehide", handlePageHide);
  };
}
