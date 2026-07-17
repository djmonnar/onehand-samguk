import {
  getApps,
  initializeApp,
  type FirebaseApp,
  type FirebaseOptions,
} from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  type Auth,
} from "firebase/auth";
import {
  getFirestore,
  type Firestore,
} from "firebase/firestore";

export const FIREBASE_CONFIG: Readonly<FirebaseOptions> = Object.freeze({
  apiKey: "AIzaSyD1RucKnLnQ6j7jE1FIsx6LVP6QTYZytbQ",
  authDomain: "samguk-22169.firebaseapp.com",
  projectId: "samguk-22169",
  storageBucket: "samguk-22169.firebasestorage.app",
  messagingSenderId: "454306874970",
  appId: "1:454306874970:web:178973b727fdc30e78fa63",
});

const DEFAULT_APP_NAME = "[DEFAULT]";

let firebaseApp: FirebaseApp | undefined;
let firebaseAuth: Auth | undefined;
let firebaseFirestore: Firestore | undefined;
let googleAuthProvider: GoogleAuthProvider | undefined;

function assertBrowser(): void {
  if (typeof window === "undefined") {
    throw new Error("Firebase client services are only available in the browser");
  }
}

/**
 * Returns the browser Firebase app without initializing the SDK during SSR or
 * at module evaluation time. The global app lookup also survives Next.js HMR.
 */
export function getFirebaseApp(): FirebaseApp {
  assertBrowser();

  if (firebaseApp === undefined) {
    firebaseApp =
      getApps().find((app) => app.name === DEFAULT_APP_NAME) ??
      initializeApp(FIREBASE_CONFIG);
  }

  return firebaseApp;
}

export function getFirebaseAuth(): Auth {
  assertBrowser();
  firebaseAuth ??= getAuth(getFirebaseApp());
  return firebaseAuth;
}

export function getFirebaseFirestore(): Firestore {
  assertBrowser();
  firebaseFirestore ??= getFirestore(getFirebaseApp());
  return firebaseFirestore;
}

export function getGoogleAuthProvider(): GoogleAuthProvider {
  assertBrowser();
  googleAuthProvider ??= new GoogleAuthProvider();
  return googleAuthProvider;
}
