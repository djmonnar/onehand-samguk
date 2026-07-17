import { afterEach, describe, expect, it, vi } from "vitest";
import { CURRENT_SAVE_VERSION, createInitialSave } from "@/data";
import {
  SAVE_BACKUP_KEY,
  SAVE_CORRUPT_KEY,
  SAVE_STORAGE_KEY,
  cancelPendingSave,
  loadSaveWithReport,
  migrateSave,
  resetSave,
  saveGame,
  scheduleSave,
  type StorageLike,
} from "./save-service";

class MemoryStorage implements StorageLike {
  private readonly values = new Map<string, string>();

  public getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  public setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  public removeItem(key: string): void {
    this.values.delete(key);
  }
}

const FIXED_NOW = new Date("2026-07-16T03:00:00.000Z");

afterEach(() => {
  cancelPendingSave();
  vi.useRealTimers();
});

describe("save migration", () => {
  it("migrates v1 numeric pity and fills newly versioned fields", () => {
    const current = createInitialSave(FIXED_NOW);
    const legacy: Record<string, unknown> = {
      ...current,
      saveVersion: 1,
      player: { ...current.player, gold: 31_337 },
      bannerPity: { "hero-recruitment": 17 },
    };
    delete legacy.items;
    delete legacy.formation;

    const migrated = migrateSave(legacy, FIXED_NOW);

    expect(migrated.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(migrated.player.gold).toBe(31_337);
    expect(migrated.formation).toEqual(current.formation);
    expect(migrated.items).toEqual(current.items);
    expect(migrated.bannerPity["hero-recruitment"]).toEqual({
      drawsSinceLegendary: 17,
      drawsSinceRare: 7,
      featuredGuaranteed: false,
      totalDraws: 17,
    });
  });

  it("rejects future save versions", () => {
    expect(() => migrateSave({ saveVersion: CURRENT_SAVE_VERSION + 1 }, FIXED_NOW)).toThrow(
      "Unsupported future save version",
    );
  });
});

describe("save recovery", () => {
  it("recovers a corrupt primary from the last valid backup", () => {
    const storage = new MemoryStorage();
    const backup = createInitialSave(FIXED_NOW);
    backup.player.gold = 88_888;
    storage.setItem(SAVE_STORAGE_KEY, "{broken-json");
    storage.setItem(SAVE_BACKUP_KEY, JSON.stringify(backup));

    const loaded = loadSaveWithReport(storage, FIXED_NOW);

    expect(loaded.source).toBe("backup");
    expect(loaded.issue).toBe("backup-recovered");
    expect(loaded.save.player.gold).toBe(88_888);
    expect(storage.getItem(SAVE_CORRUPT_KEY)).toBe("{broken-json");
    expect(JSON.parse(storage.getItem(SAVE_STORAGE_KEY) ?? "{}")).toMatchObject({
      player: { gold: 88_888 },
    });
  });

  it("falls back to an exact initial save if both copies are unusable", () => {
    const storage = new MemoryStorage();
    storage.setItem(SAVE_STORAGE_KEY, "null");
    storage.setItem(SAVE_BACKUP_KEY, "[]");

    const loaded = loadSaveWithReport(storage, FIXED_NOW);

    expect(loaded.source).toBe("initial");
    expect(loaded.issue).toBe("primary-corrupt");
    expect(loaded.save.player.gold).toBe(20_000);
    expect(loaded.save.player.jade).toBe(2_000);
  });

  it("reports unavailable storage instead of throwing when reads fail", () => {
    const storage: StorageLike = {
      getItem: () => {
        throw new DOMException("blocked", "SecurityError");
      },
      setItem: () => {
        throw new DOMException("blocked", "SecurityError");
      },
      removeItem: () => {
        throw new DOMException("blocked", "SecurityError");
      },
    };

    expect(() => loadSaveWithReport(storage, FIXED_NOW)).not.toThrow();
    expect(loadSaveWithReport(storage, FIXED_NOW)).toMatchObject({
      source: "initial",
      issue: "storage-unavailable",
      save: { player: { gold: 20_000 } },
    });
  });
});

describe("debounced persistence", () => {
  it("coalesces rapid updates and writes only the newest valid save", () => {
    vi.useFakeTimers();
    const storage = new MemoryStorage();
    const first = createInitialSave(FIXED_NOW);
    const second = { ...first, player: { ...first.player, jade: 1_234 } };

    scheduleSave(first, 250, storage);
    scheduleSave(second, 250, storage);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();

    vi.advanceTimersByTime(249);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();
    vi.advanceTimersByTime(1);

    expect(JSON.parse(storage.getItem(SAVE_STORAGE_KEY) ?? "{}")).toMatchObject({
      player: { jade: 1_234 },
    });
  });

  it("returns failure and notifies observers when writes are unavailable", () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();
    const storage: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException("quota", "QuotaExceededError");
      },
      removeItem: () => undefined,
    };
    const save = createInitialSave(FIXED_NOW);

    expect(saveGame(save, storage, FIXED_NOW)).toBe(false);
    scheduleSave(save, 10, storage, onComplete);
    expect(() => vi.advanceTimersByTime(10)).not.toThrow();
    expect(onComplete).toHaveBeenCalledWith(false);
  });

  it("does not throw when storage removal is blocked", () => {
    const storage: StorageLike = {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => {
        throw new DOMException("blocked", "SecurityError");
      },
    };

    expect(() => resetSave(storage)).not.toThrow();
  });
});
