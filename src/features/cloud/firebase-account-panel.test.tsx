import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInitialSave } from "@/data";
import { cancelPendingSave } from "@/services/save-service";
import { useGameStore } from "@/stores/game-store";

const firebaseMocks = vi.hoisted(() => ({
  auth: { name: "mock-auth" },
  provider: { name: "mock-google-provider" },
  observer: null as ((user: unknown | null) => void) | null,
  signInWithPopup: vi.fn(),
  signOut: vi.fn(),
  unsubscribe: vi.fn(),
}));

const cloudMocks = vi.hoisted(() => ({
  loadCloudSave: vi.fn(),
  saveCloudSave: vi.fn(),
}));

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: vi.fn((
    _auth: unknown,
    observer: (user: unknown | null) => void,
  ) => {
    firebaseMocks.observer = observer;
    return firebaseMocks.unsubscribe;
  }),
  signInWithPopup: firebaseMocks.signInWithPopup,
  signOut: firebaseMocks.signOut,
}));

vi.mock("@/lib/firebase-client", () => ({
  getFirebaseAuth: () => firebaseMocks.auth,
  getGoogleAuthProvider: () => firebaseMocks.provider,
}));

vi.mock("@/services/cloud-save-service", () => ({
  loadCloudSave: cloudMocks.loadCloudSave,
  saveCloudSave: cloudMocks.saveCloudSave,
}));

import { FirebaseAccountPanel } from "./firebase-account-panel";

const LOCAL_DATE = new Date("2026-07-17T01:00:00.000Z");
const CLOUD_DATE = new Date("2026-07-17T02:00:00.000Z");
const NEWER_CLOUD_DATE = new Date("2026-07-17T03:00:00.000Z");
const USER = {
  uid: "google-user-1",
  displayName: "유비",
  email: "liubei@example.com",
};

function loadLocalSave(date = LOCAL_DATE, gold = 20_000) {
  const save = createInitialSave(date);
  save.player.gold = gold;
  useGameStore.setState({
    save,
    hydrated: true,
    saveRecoveryNotice: null,
    screen: "home",
    selectedFormation: { ...save.formation },
    currentBattleStageId: "chapter-1-stage-1",
    debugMode: false,
  });
  return save;
}

async function emitAuth(user: typeof USER | null) {
  await act(async () => {
    firebaseMocks.observer?.(user);
  });
}

beforeEach(() => {
  localStorage.clear();
  firebaseMocks.observer = null;
  firebaseMocks.signInWithPopup.mockReset().mockResolvedValue({ user: USER });
  firebaseMocks.signOut.mockReset().mockResolvedValue(undefined);
  firebaseMocks.unsubscribe.mockReset();
  cloudMocks.loadCloudSave.mockReset().mockResolvedValue(null);
  cloudMocks.saveCloudSave.mockReset().mockResolvedValue({ status: "written" });
  loadLocalSave();
});

afterEach(() => {
  cleanup();
  cancelPendingSave();
});

describe("Firebase account panel", () => {
  it("opens an accessible signed-out dialog and starts Google popup login", async () => {
    const user = userEvent.setup();
    render(<FirebaseAccountPanel />);
    await emitAuth(null);

    await user.click(screen.getByRole("button", { name: "클라우드 계정 열기" }));

    expect(screen.getByRole("dialog", { name: "클라우드 계정" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Google로 로그인" }));

    expect(firebaseMocks.signInWithPopup).toHaveBeenCalledWith(
      firebaseMocks.auth,
      firebaseMocks.provider,
    );
  });

  it("creates the first cloud document, then shows the signed-in identity", async () => {
    const localSave = loadLocalSave(LOCAL_DATE, 31_337);
    render(<FirebaseAccountPanel />);

    await emitAuth(USER);

    await waitFor(() => {
      expect(cloudMocks.saveCloudSave).toHaveBeenCalledWith(USER.uid, localSave);
    });

    await userEvent.click(screen.getByRole("button", { name: "클라우드 계정 열기" }));
    expect(screen.getByText("유비")).toBeInTheDocument();
    expect(screen.getByText("liubei@example.com")).toBeInTheDocument();
    expect(screen.getByText("클라우드 저장을 시작했습니다.")).toBeInTheDocument();
  });

  it("loads a newer cloud save without uploading the older local render", async () => {
    loadLocalSave(LOCAL_DATE, 10_000);
    const cloudSave = createInitialSave(CLOUD_DATE);
    cloudSave.player.gold = 88_888;
    cloudMocks.loadCloudSave.mockResolvedValue({
      ownerUid: USER.uid,
      sourceSaveVersion: cloudSave.saveVersion,
      save: cloudSave,
      updatedAt: CLOUD_DATE,
    });

    render(<FirebaseAccountPanel />);
    await emitAuth(USER);

    await waitFor(() => {
      expect(useGameStore.getState().save.player.gold).toBe(88_888);
    });
    expect(useGameStore.getState().save.lastSavedAt).toBe(cloudSave.lastSavedAt);
    expect(cloudMocks.saveCloudSave).not.toHaveBeenCalled();
  });

  it("uploads the local save when it is newer than the cloud document", async () => {
    const localSave = loadLocalSave(CLOUD_DATE, 77_777);
    const cloudSave = createInitialSave(LOCAL_DATE);
    cloudSave.player.gold = 1_000;
    cloudMocks.loadCloudSave.mockResolvedValue({
      ownerUid: USER.uid,
      sourceSaveVersion: cloudSave.saveVersion,
      save: cloudSave,
      updatedAt: LOCAL_DATE,
    });

    render(<FirebaseAccountPanel />);
    await emitAuth(USER);

    await waitFor(() => {
      expect(cloudMocks.saveCloudSave).toHaveBeenCalledWith(USER.uid, localSave);
    });
    expect(useGameStore.getState().save.player.gold).toBe(77_777);
  });

  it("reconciles to a newer cloud save discovered by the write transaction", async () => {
    const localSave = loadLocalSave(CLOUD_DATE, 77_777);
    const initiallyLoadedCloud = createInitialSave(LOCAL_DATE);
    const racedCloudSave = createInitialSave(NEWER_CLOUD_DATE);
    racedCloudSave.player.gold = 99_999;
    cloudMocks.loadCloudSave.mockResolvedValue({
      ownerUid: USER.uid,
      sourceSaveVersion: initiallyLoadedCloud.saveVersion,
      save: initiallyLoadedCloud,
      updatedAt: LOCAL_DATE,
    });
    cloudMocks.saveCloudSave.mockResolvedValue({
      status: "skipped-newer-cloud",
      cloud: {
        ownerUid: USER.uid,
        sourceSaveVersion: racedCloudSave.saveVersion,
        save: racedCloudSave,
        updatedAt: NEWER_CLOUD_DATE,
      },
    });

    render(<FirebaseAccountPanel />);
    await emitAuth(USER);

    await waitFor(() => {
      expect(cloudMocks.saveCloudSave).toHaveBeenCalledWith(USER.uid, localSave);
      expect(useGameStore.getState().save.player.gold).toBe(99_999);
    });

    await userEvent.click(screen.getByRole("button", { name: "클라우드 계정 열기" }));
    expect(screen.getByText("다른 기기의 최신 진행을 불러왔습니다.")).toBeInTheDocument();
  });
});
