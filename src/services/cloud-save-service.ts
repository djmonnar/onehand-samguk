import { z } from "zod";
import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  Timestamp,
  type DocumentReference,
  type Firestore,
} from "firebase/firestore";
import { getFirebaseFirestore } from "@/lib/firebase-client";
import { gameSaveSchema } from "@/schemas";
import type { GameSave } from "@/types";
import { migrateSave } from "./save-service";

export const CLOUD_SAVE_DOCUMENT_ID = "main";

const positiveIntegerSchema = z.number().int().positive();
const cloudSaveDocumentSchema = z.object({
  ownerUid: z.string().min(1),
  saveVersion: positiveIntegerSchema,
  save: z.object({
    saveVersion: positiveIntegerSchema,
  }).passthrough(),
  updatedAt: z.instanceof(Timestamp),
}).strict();

export interface CloudSaveRecord {
  ownerUid: string;
  /** The version stored in Firestore before any local migration. */
  sourceSaveVersion: number;
  /** A fully migrated and validated current GameSave. */
  save: GameSave;
  updatedAt: Date;
}

export interface CloudSaveOptions {
  firestore?: Firestore;
  now?: Date;
}

export type CloudSaveWriteResult =
  | { status: "written" }
  | { status: "skipped-newer-cloud"; cloud: CloudSaveRecord };

function validateUid(uid: string): string {
  if (uid.trim().length === 0 || uid.includes("/")) {
    throw new TypeError("Firebase user UID must be a non-empty document ID");
  }
  return uid;
}

export function getCloudSaveDocumentPath(uid: string): string {
  return `users/${validateUid(uid)}/gameSaves/${CLOUD_SAVE_DOCUMENT_ID}`;
}

export function getCloudSaveDocumentReference(
  uid: string,
  firestore: Firestore = getFirebaseFirestore(),
): DocumentReference {
  const validUid = validateUid(uid);
  return doc(firestore, "users", validUid, "gameSaves", CLOUD_SAVE_DOCUMENT_ID);
}

/**
 * Validates the Firestore envelope, checks ownership/version integrity, and
 * reuses the local save migration pipeline for backwards-compatible reads.
 */
export function parseCloudSaveDocument(
  input: unknown,
  expectedUid: string,
  now = new Date(),
): CloudSaveRecord {
  const validUid = validateUid(expectedUid);
  const document = cloudSaveDocumentSchema.parse(input);

  if (document.ownerUid !== validUid) {
    throw new Error("Cloud save owner does not match the signed-in user");
  }
  if (document.save.saveVersion !== document.saveVersion) {
    throw new Error("Cloud save version metadata does not match its payload");
  }

  return {
    ownerUid: document.ownerUid,
    sourceSaveVersion: document.saveVersion,
    save: migrateSave(document.save, now),
    updatedAt: document.updatedAt.toDate(),
  };
}

export async function loadCloudSave(
  uid: string,
  options: CloudSaveOptions = {},
): Promise<CloudSaveRecord | null> {
  const firestore = options.firestore ?? getFirebaseFirestore();
  const snapshot = await getDoc(getCloudSaveDocumentReference(uid, firestore));

  if (!snapshot.exists()) {
    return null;
  }

  return parseCloudSaveDocument(snapshot.data(), uid, options.now);
}

export async function saveCloudSave(
  uid: string,
  save: GameSave,
  options: Pick<CloudSaveOptions, "firestore"> = {},
): Promise<CloudSaveWriteResult> {
  const validUid = validateUid(uid);
  const validatedSave = gameSaveSchema.parse(save);
  const firestore = options.firestore ?? getFirebaseFirestore();
  const documentReference = getCloudSaveDocumentReference(validUid, firestore);
  const localSavedAt = Date.parse(validatedSave.lastSavedAt);

  return runTransaction(firestore, async (transaction) => {
    const snapshot = await transaction.get(documentReference);

    if (snapshot.exists()) {
      const cloud = parseCloudSaveDocument(snapshot.data(), validUid);
      const cloudSavedAt = Date.parse(cloud.save.lastSavedAt);

      // Firestore retries this callback if another client changes the document
      // after the read. Consequently an older device can never commit over a
      // save that became newer while this transaction was in flight.
      if (cloudSavedAt > localSavedAt) {
        return { status: "skipped-newer-cloud", cloud } as const;
      }
    }

    transaction.set(documentReference, {
      ownerUid: validUid,
      saveVersion: validatedSave.saveVersion,
      save: validatedSave,
      updatedAt: serverTimestamp(),
    });

    return { status: "written" } as const;
  });
}
