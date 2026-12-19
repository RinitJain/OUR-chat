import { initializeApp } from "firebase/app";
import {
  browserLocalPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
} from "firebase/auth";
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore";

const env = import.meta.env;

const firebaseConfig = {
  apiKey: env.REACT_APP_FIREBASE_API_KEY ?? env.VITE_FIREBASE_API_KEY,
  authDomain: env.REACT_APP_FIREBASE_AUTH_DOMAIN ?? env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.REACT_APP_FIREBASE_PROJECT_ID ?? env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.REACT_APP_FIREBASE_STORAGE_BUCKET ?? env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID ?? env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.REACT_APP_FIREBASE_APP_ID ?? env.VITE_FIREBASE_APP_ID,
};

export const usingEmulators = env.VITE_USE_EMULATORS === "true";

export const app = initializeApp(
  usingEmulators ? { ...firebaseConfig, apiKey: firebaseConfig.apiKey || "demo-key", projectId: firebaseConfig.projectId || "demo-ourchat" } : firebaseConfig,
);

// Firebase keeps the session itself (IndexedDB). Nothing about the user or
// their tokens is copied into localStorage any more.
export const auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence],
});

// The persistent cache keeps unsent messages on the device: if the tab is
// closed or the network drops right after pressing send, the write is
// replayed on the next visit instead of being lost.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

if (usingEmulators) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}

/** The one collection both the old and the new app share. Never renamed. */
export const MESSAGES = "messages";
