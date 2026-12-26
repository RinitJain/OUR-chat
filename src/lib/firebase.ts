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
import { connectStorageEmulator, getStorage } from "firebase/storage";

// Read each variable by its full name. Passing `import.meta.env` around as an
// object makes Vite embed every build variable in the public bundle.

const firebaseConfig = {
  apiKey: import.meta.env.REACT_APP_FIREBASE_API_KEY ?? import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.REACT_APP_FIREBASE_AUTH_DOMAIN ?? import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.REACT_APP_FIREBASE_PROJECT_ID ?? import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.REACT_APP_FIREBASE_STORAGE_BUCKET ?? import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID ?? import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.REACT_APP_FIREBASE_APP_ID ?? import.meta.env.VITE_FIREBASE_APP_ID,
};

export const usingEmulators = import.meta.env.VITE_USE_EMULATORS === "true";

export const app = initializeApp(
  usingEmulators ? { ...firebaseConfig, apiKey: firebaseConfig.apiKey || "demo-key", projectId: firebaseConfig.projectId || "demo-ourchat", storageBucket: "demo-ourchat.appspot.com" } : firebaseConfig,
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

export const storage = getStorage(app);

if (usingEmulators) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  connectStorageEmulator(storage, "127.0.0.1", 9199);
}

/** The one collection both the old and the new app share. Never renamed. */
export const MESSAGES = "messages";
