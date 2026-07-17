import { Timestamp } from "firebase/firestore";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CURRENT_SAVE_VERSION, createInitialSave } from "@/data";
import {
  getCloudSaveDocumentPath,
  parseCloudSaveDocument,
  saveCloudSave,
} from "./cloud-save-service";

const firestoreMocks = vi.hoisted(() => ({
  documentReference: { path: "users/firebase-user-1/gameSaves/main" },
  runTransaction: vi.fn(),
  serverTimestamp: vi.fn(() => ({ __type: "server-timestamp" })),
}));

vi.mock("firebase/firestore", async (importOriginal) => {
  const actual = await importOriginal<typeof import("firebase/firestore")>();
  return {
    ...actual,
    doc: vi.fn(() => firestoreMocks.documentReference),
    runTransaction: firestoreMocks.runTransaction,
    serverTimestamp: firestoreMocks.serverTimestamp,
  };
});

const FIXED_NOW = new Date("2026-07-17T03:00:00.000Z");
const CLOUD_UPDATED_AT = new Date("2026-07-17T03:05:00.000Z");

function createCloudDocument() {
  const save = createInitialSave(FIXED_NOW);
  return {
    ownerUid: "firebase-user-1",
    saveVersion: save.saveVersion,
    save,
    updatedAt: Timestamp.fromDate(CLOUD_UPDATED_AT),
  };
}

function prepareTransaction(document: ReturnType<typeof createCloudDocument> | null) {
  const get = vi.fn().mockResolvedValue({
    exists: () => document !== null,
    data: () => document,
  });
  const set = vi.fn();
  firestoreMocks.runTransaction.mockImplementation(async (
    _firestore: unknown,
    update: (transaction: { get: typeof get; set: typeof set }) => unknown,
  ) => update({ get, set }));
  return { get, set };
}

beforeEach(() => {
  firestoreMocks.runTransaction.mockReset();
  firestoreMocks.serverTimestamp.mockClear();
});

describe("cloud save service", () => {
  it("uses the private per-user main save path", () => {
    expect(getCloudSaveDocumentPath("firebase-user-1")).toBe(
      "users/firebase-user-1/gameSaves/main",
    );
    expect(() => getCloudSaveDocumentPath("../other-user")).toThrow(TypeError);
  });

  it("validates and returns a current cloud save", () => {
    const parsed = parseCloudSaveDocument(
      createCloudDocument(),
      "firebase-user-1",
      FIXED_NOW,
    );

    expect(parsed.ownerUid).toBe("firebase-user-1");
    expect(parsed.sourceSaveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(parsed.save).toEqual(createInitialSave(FIXED_NOW));
    expect(parsed.updatedAt).toEqual(CLOUD_UPDATED_AT);
  });

  it("migrates an older payload through the existing save loader", () => {
    const document = createCloudDocument();
    const legacySave = {
      ...document.save,
      saveVersion: 2,
    };

    const parsed = parseCloudSaveDocument(
      {
        ...document,
        saveVersion: 2,
        save: legacySave,
      },
      "firebase-user-1",
      FIXED_NOW,
    );

    expect(parsed.sourceSaveVersion).toBe(2);
    expect(parsed.save.saveVersion).toBe(CURRENT_SAVE_VERSION);
  });

  it("rejects cross-user, mismatched, and malformed documents", () => {
    const document = createCloudDocument();

    expect(() =>
      parseCloudSaveDocument(document, "firebase-user-2", FIXED_NOW),
    ).toThrow("owner");
    expect(() =>
      parseCloudSaveDocument(
        { ...document, saveVersion: document.saveVersion + 1 },
        "firebase-user-1",
        FIXED_NOW,
      ),
    ).toThrow("version metadata");
    expect(() =>
      parseCloudSaveDocument(
        { ...document, updatedAt: "not-a-timestamp" },
        "firebase-user-1",
        FIXED_NOW,
      ),
    ).toThrow();
    expect(() =>
      parseCloudSaveDocument(
        { ...document, unexpected: true },
        "firebase-user-1",
        FIXED_NOW,
      ),
    ).toThrow();
  });

  it("writes through a transaction when the local save is newest", async () => {
    const remoteDocument = createCloudDocument();
    const localSave = createInitialSave(new Date("2026-07-17T03:10:00.000Z"));
    const transaction = prepareTransaction(remoteDocument);

    const result = await saveCloudSave("firebase-user-1", localSave, {
      firestore: {} as never,
    });

    expect(result).toEqual({ status: "written" });
    expect(transaction.get).toHaveBeenCalledWith(firestoreMocks.documentReference);
    expect(transaction.set).toHaveBeenCalledWith(
      firestoreMocks.documentReference,
      expect.objectContaining({
        ownerUid: "firebase-user-1",
        saveVersion: localSave.saveVersion,
        save: localSave,
        updatedAt: { __type: "server-timestamp" },
      }),
    );
  });

  it("does not overwrite a cloud save that became newer during the transaction", async () => {
    const remoteDocument = createCloudDocument();
    remoteDocument.save = createInitialSave(CLOUD_UPDATED_AT);
    const localSave = createInitialSave(FIXED_NOW);
    const transaction = prepareTransaction(remoteDocument);

    const result = await saveCloudSave("firebase-user-1", localSave, {
      firestore: {} as never,
    });

    expect(result).toEqual(expect.objectContaining({
      status: "skipped-newer-cloud",
      cloud: expect.objectContaining({ save: remoteDocument.save }),
    }));
    expect(transaction.set).not.toHaveBeenCalled();
  });
});
