"use client";

import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from "firebase/auth";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import {
  getFirebaseAuth,
  getGoogleAuthProvider,
} from "@/lib/firebase-client";
import {
  loadCloudSave,
  saveCloudSave,
  type CloudSaveWriteResult,
} from "@/services/cloud-save-service";
import { useGameStore } from "@/stores/game-store";
import type { GameSave } from "@/types";

const AUTO_SAVE_DELAY_MS = 900;

type SyncPhase = "idle" | "loading" | "syncing" | "success" | "error";

interface SyncStatus {
  phase: SyncPhase;
  message: string;
}

const SIGNED_OUT_STATUS: SyncStatus = {
  phase: "idle",
  message: "Google 계정으로 로그인하면 진행 상황을 안전하게 동기화합니다.",
};

function serializeSave(save: GameSave): string {
  return JSON.stringify(save);
}

function savedAt(save: GameSave): number {
  const timestamp = Date.parse(save.lastSavedAt);
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return "알 수 없는 오류가 발생했습니다.";
}

/**
 * Firebase authentication and cloud-save controls. Initial reconciliation is
 * intentionally completed before automatic writes are enabled, so an older
 * local render can never overwrite a newer cloud document during sign-in.
 */
export function FirebaseAccountPanel() {
  const save = useGameStore((state) => state.save);
  const screen = useGameStore((state) => state.screen);
  const replaceSaveFromCloud = useGameStore((state) => state.replaceSaveFromCloud);
  const titleId = useId();
  const descriptionId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const authRef = useRef<Auth | null>(null);
  const userRef = useRef<User | null>(null);
  const mountedRef = useRef(true);
  const syncGenerationRef = useRef(0);
  const readyRef = useRef(false);
  const lastSyncedSaveRef = useRef<string | null>(null);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const writeChainRef = useRef<Promise<void>>(Promise.resolve());

  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<SyncStatus>(SIGNED_OUT_STATUS);

  const clearAutoSaveTimer = useCallback(() => {
    if (autoSaveTimerRef.current !== null) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
  }, []);

  const isCurrentSession = useCallback((uid: string, generation: number) => (
    mountedRef.current &&
    userRef.current?.uid === uid &&
    syncGenerationRef.current === generation
  ), []);

  const acceptNewerCloudWriteResult = useCallback((
    result: CloudSaveWriteResult,
    uid: string,
    generation: number,
  ): boolean => {
    if (result.status === "written") return false;
    if (!isCurrentSession(uid, generation)) return true;

    // Record the fingerprint before replacing Zustand state so the resulting
    // render cannot immediately enqueue the cloud save as a local write.
    lastSyncedSaveRef.current = serializeSave(result.cloud.save);
    replaceSaveFromCloud(result.cloud.save);
    setStatus({
      phase: "success",
      message: "다른 기기의 최신 진행을 불러왔습니다.",
    });
    return true;
  }, [isCurrentSession, replaceSaveFromCloud]);

  const reconcile = useCallback(async (firebaseUser: User, generation: number) => {
    const uid = firebaseUser.uid;

    try {
      // Let an already-started automatic write finish before reading Firestore.
      // Queued writes from an older generation see the guard and become no-ops.
      await writeChainRef.current.catch(() => undefined);
      if (!isCurrentSession(uid, generation)) return;

      setStatus({
        phase: "loading",
        message: "기기와 클라우드의 저장 데이터를 비교하고 있습니다.",
      });
      const cloud = await loadCloudSave(uid);
      if (!isCurrentSession(uid, generation)) return;

      const localSave = useGameStore.getState().save;
      const localFingerprint = serializeSave(localSave);

      if (cloud === null) {
        setStatus({ phase: "syncing", message: "첫 클라우드 저장을 만들고 있습니다." });
        const writeResult = await saveCloudSave(uid, localSave);
        if (!isCurrentSession(uid, generation)) return;
        if (!acceptNewerCloudWriteResult(writeResult, uid, generation)) {
          lastSyncedSaveRef.current = localFingerprint;
          setStatus({ phase: "success", message: "클라우드 저장을 시작했습니다." });
        }
      } else {
        const cloudFingerprint = serializeSave(cloud.save);
        const cloudSavedAt = savedAt(cloud.save);
        const localSavedAt = savedAt(localSave);

        if (cloudSavedAt > localSavedAt) {
          // Set the fingerprint before updating Zustand. The resulting render
          // therefore cannot enqueue the just-loaded cloud save as a new write.
          lastSyncedSaveRef.current = cloudFingerprint;
          replaceSaveFromCloud(cloud.save);
          setStatus({
            phase: "success",
            message: "클라우드의 최신 진행을 불러왔습니다.",
          });
        } else if (localSavedAt > cloudSavedAt) {
          setStatus({
            phase: "syncing",
            message: "이 기기의 최신 진행을 클라우드에 저장하고 있습니다.",
          });
          const writeResult = await saveCloudSave(uid, localSave);
          if (!isCurrentSession(uid, generation)) return;
          if (!acceptNewerCloudWriteResult(writeResult, uid, generation)) {
            lastSyncedSaveRef.current = localFingerprint;
            setStatus({
              phase: "success",
              message: "이 기기의 최신 진행을 클라우드에 저장했습니다.",
            });
          }
        } else if (cloudFingerprint !== localFingerprint) {
          // Equal timestamps cannot establish a newer local version. Prefer the
          // durable cloud copy instead of destructively overwriting it.
          lastSyncedSaveRef.current = cloudFingerprint;
          replaceSaveFromCloud(cloud.save);
          setStatus({
            phase: "success",
            message: "동일 시각의 충돌에서 클라우드 진행을 유지했습니다.",
          });
        } else {
          lastSyncedSaveRef.current = localFingerprint;
          setStatus({
            phase: "success",
            message: "기기와 클라우드 저장이 최신 상태입니다.",
          });
        }
      }

      if (isCurrentSession(uid, generation)) {
        readyRef.current = true;
        setReady(true);
      }
    } catch (error) {
      if (!isCurrentSession(uid, generation)) return;
      readyRef.current = false;
      setReady(false);
      setStatus({
        phase: "error",
        message: `동기화하지 못했습니다: ${errorMessage(error)}`,
      });
    }
  }, [acceptNewerCloudWriteResult, isCurrentSession, replaceSaveFromCloud]);

  const beginReconciliation = useCallback((firebaseUser: User) => {
    clearAutoSaveTimer();
    const generation = syncGenerationRef.current + 1;
    syncGenerationRef.current = generation;
    readyRef.current = false;
    setReady(false);
    setStatus({
      phase: "loading",
      message: "클라우드 저장 연결을 준비하고 있습니다.",
    });
    void reconcile(firebaseUser, generation);
  }, [clearAutoSaveTimer, reconcile]);

  const enqueueAutomaticSave = useCallback((uid: string, generation: number) => {
    const operation = writeChainRef.current
      .catch(() => undefined)
      .then(async () => {
        if (!readyRef.current || !isCurrentSession(uid, generation)) return;

        const latestSave = useGameStore.getState().save;
        const fingerprint = serializeSave(latestSave);
        if (fingerprint === lastSyncedSaveRef.current) return;

        setStatus({ phase: "syncing", message: "진행 상황을 자동 저장하고 있습니다." });
        try {
          const writeResult = await saveCloudSave(uid, latestSave);
          if (!isCurrentSession(uid, generation)) return;
          if (acceptNewerCloudWriteResult(writeResult, uid, generation)) return;
          lastSyncedSaveRef.current = fingerprint;
          setStatus({ phase: "success", message: "클라우드에 자동 저장했습니다." });
        } catch (error) {
          if (!isCurrentSession(uid, generation)) return;
          setStatus({
            phase: "error",
            message: `자동 저장하지 못했습니다: ${errorMessage(error)}`,
          });
        }
      });

    // All writes are serialized so an older request cannot finish last and
    // overwrite a newer save.
    writeChainRef.current = operation;
  }, [acceptNewerCloudWriteResult, isCurrentSession]);

  useEffect(() => {
    mountedRef.current = true;
    let unsubscribe: () => void = () => {};

    try {
      const auth = getFirebaseAuth();
      authRef.current = auth;
      unsubscribe = onAuthStateChanged(
        auth,
        (nextUser) => {
          clearAutoSaveTimer();
          userRef.current = nextUser;
          setUser(nextUser);
          lastSyncedSaveRef.current = null;

          if (nextUser === null) {
            syncGenerationRef.current += 1;
            readyRef.current = false;
            setReady(false);
            setStatus(SIGNED_OUT_STATUS);
            return;
          }

          beginReconciliation(nextUser);
        },
        (error) => {
          readyRef.current = false;
          setReady(false);
          setStatus({
            phase: "error",
            message: `로그인 상태를 확인하지 못했습니다: ${errorMessage(error)}`,
          });
        },
      );
    } catch (error) {
      queueMicrotask(() => {
        if (!mountedRef.current) return;
        setStatus({
          phase: "error",
          message: `Firebase를 시작하지 못했습니다: ${errorMessage(error)}`,
        });
      });
    }

    return () => {
      mountedRef.current = false;
      syncGenerationRef.current += 1;
      readyRef.current = false;
      clearAutoSaveTimer();
      unsubscribe();
    };
  }, [beginReconciliation, clearAutoSaveTimer]);

  useEffect(() => {
    clearAutoSaveTimer();
    if (!ready || user === null || serializeSave(save) === lastSyncedSaveRef.current) {
      return;
    }

    const uid = user.uid;
    const generation = syncGenerationRef.current;
    autoSaveTimerRef.current = setTimeout(() => {
      autoSaveTimerRef.current = null;
      enqueueAutomaticSave(uid, generation);
    }, AUTO_SAVE_DELAY_MS);

    return clearAutoSaveTimer;
  }, [clearAutoSaveTimer, enqueueAutomaticSave, ready, save, user]);

  useEffect(() => {
    if (!open) return;

    dialogRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  const handleSignIn = async () => {
    setStatus({ phase: "loading", message: "Google 로그인 창을 열고 있습니다." });
    try {
      await signInWithPopup(
        authRef.current ?? getFirebaseAuth(),
        getGoogleAuthProvider(),
      );
    } catch (error) {
      setStatus({
        phase: "error",
        message: `Google 로그인에 실패했습니다: ${errorMessage(error)}`,
      });
    }
  };

  const handleSignOut = async () => {
    clearAutoSaveTimer();
    readyRef.current = false;
    setReady(false);
    setStatus({ phase: "syncing", message: "로그아웃하고 있습니다." });
    try {
      await signOut(authRef.current ?? getFirebaseAuth());
    } catch (error) {
      setStatus({
        phase: "error",
        message: `로그아웃하지 못했습니다: ${errorMessage(error)}`,
      });
    }
  };

  const closePanel = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div className={`firebase-account${screen === "home" ? "" : " firebase-account--launcher-hidden"}`}>
      <button
        ref={triggerRef}
        className={`firebase-account__trigger firebase-account__trigger--${status.phase}`}
        type="button"
        aria-label="클라우드 계정 열기"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <span aria-hidden="true">☁</span>
        <span className="firebase-account__trigger-label">
          {user === null ? "로그인" : status.phase === "syncing" ? "저장 중" : "연결됨"}
        </span>
      </button>

      {open ? (
        <div
          className="firebase-account__backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closePanel();
          }}
        >
          <div
            ref={dialogRef}
            className="firebase-account__dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descriptionId}
            tabIndex={-1}
          >
            <header className="firebase-account__header">
              <div>
                <p className="firebase-account__eyebrow">FIREBASE CLOUD SAVE</p>
                <h2 id={titleId}>클라우드 계정</h2>
              </div>
              <button
                className="firebase-account__close"
                type="button"
                aria-label="클라우드 계정 닫기"
                onClick={closePanel}
              >
                ×
              </button>
            </header>

            {user === null ? (
              <div className="firebase-account__signed-out">
                <p id={descriptionId}>
                  Google 계정에 연결하면 다른 기기에서도 같은 장수와 원정 진행을 이어갈 수 있습니다.
                </p>
                <button
                  className="firebase-account__primary-action"
                  type="button"
                  disabled={status.phase === "loading"}
                  onClick={() => void handleSignIn()}
                >
                  Google로 로그인
                </button>
              </div>
            ) : (
              <div className="firebase-account__signed-in">
                <div id={descriptionId} className="firebase-account__identity">
                  <span className="firebase-account__avatar" aria-hidden="true">
                    {(user.displayName ?? user.email ?? "장").slice(0, 1).toUpperCase()}
                  </span>
                  <span>
                    <strong>{user.displayName ?? "삼국지 장수"}</strong>
                    <small>{user.email ?? "Google 계정"}</small>
                  </span>
                </div>
                <div className="firebase-account__actions">
                  <button
                    className="firebase-account__primary-action"
                    type="button"
                    disabled={!ready || status.phase === "loading" || status.phase === "syncing"}
                    onClick={() => beginReconciliation(user)}
                  >
                    지금 동기화
                  </button>
                  <button
                    className="firebase-account__secondary-action"
                    type="button"
                    onClick={() => void handleSignOut()}
                  >
                    로그아웃
                  </button>
                </div>
              </div>
            )}

            <p
              className={`firebase-account__status firebase-account__status--${status.phase}`}
              role={status.phase === "error" ? "alert" : "status"}
              aria-live="polite"
            >
              {status.message}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
