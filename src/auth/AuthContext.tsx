import { outbox } from "../media/outbox";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  type User,
} from "firebase/auth";
import { clearIndexedDbPersistence, terminate, waitForPendingWrites } from "firebase/firestore";
import { auth, db } from "../lib/firebase";
import type { Me } from "../lib/messages";

export type LogoutResult = "done" | "pending-writes";

interface AuthValue {
  user: User | null;
  me: Me | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<void>;
  /** Refuses (returns "pending-writes") if unsent messages are still queued, unless forced. */
  logout: (opts?: { force?: boolean }) => Promise<LogoutResult>;
  changePassword: (current: string, next: string) => Promise<void>;
  requestReset: (email: string) => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [ready, setReady] = useState(false);

  useEffect(
    () =>
      onAuthStateChanged(auth, (u) => {
        setUser(u);
        setReady(true);
      }),
    [],
  );

  const login = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const logout = useCallback(async ({ force = false } = {}): Promise<LogoutResult> => {
    const flushed = await Promise.race([
      waitForPendingWrites(db).then(() => true),
      sleep(4000).then(() => false),
    ]);
    // Photos and files still uploading live in their own on-device queue.
    const uid = auth.currentUser?.uid;
    const unsent = uid ? await outbox.list(uid).catch(() => []) : [];
    if ((!flushed || unsent.length > 0) && !force) return "pending-writes";

    await signOut(auth);
    if (flushed) {
      // Nothing unsent: wipe the on-device message cache so a shared device
      // keeps nothing behind.
      await terminate(db);
      await clearIndexedDbPersistence(db).catch(() => undefined);
    }
    // If writes are still queued we keep the cache: they replay the next time
    // the same person signs in on this device. No message is thrown away.
    window.location.assign("/");
    return "done";
  }, []);

  const changePassword = useCallback(async (current: string, next: string) => {
    const u = auth.currentUser;
    if (!u?.email) throw new Error("Not signed in");
    await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, current));
    await updatePassword(u, next);
  }, []);

  const requestReset = useCallback(async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      // Don't reveal whether an address has an account; only surface
      // problems the person can act on.
      const code = (err as { code?: string }).code ?? "";
      if (code === "auth/invalid-email" || code === "auth/network-request-failed" || code === "auth/too-many-requests") throw err;
    }
  }, []);

  const me = useMemo<Me | null>(
    () => (user ? { uid: user.uid, displayName: user.displayName, email: user.email } : null),
    [user],
  );

  const value = useMemo(
    () => ({ user, me, ready, login, logout, changePassword, requestReset }),
    [user, me, ready, login, logout, changePassword, requestReset],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error("useAuth must be used inside AuthProvider");
  return v;
}

/** Human messages for Firebase Auth error codes. Sign-in errors stay generic on purpose. */
export function authErrorMessage(err: unknown): string {
  const code = (err as { code?: string })?.code ?? "";
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/invalid-email":
    case "auth/invalid-login-credentials":
      return "That email and password don't match.";
    case "auth/too-many-requests":
      return "Too many attempts. Wait a few minutes, or reset your password.";
    case "auth/network-request-failed":
      return "No connection. Check your internet and try again.";
    case "auth/user-disabled":
      return "This account has been turned off.";
    case "auth/requires-recent-login":
      return "Please sign in again, then change your password.";
    case "auth/weak-password":
    case "auth/password-does-not-meet-requirements":
      return "That password isn't strong enough.";
    default:
      return "Something went wrong. Please try again.";
  }
}
