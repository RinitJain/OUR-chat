// Runs against the local Firebase emulators only (never production):
//   npm run test:firebase
// Covers the draft security rules and the cleanup function's 24-hour rule.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { initializeApp as initClient, deleteApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword, signOut } from "firebase/auth";
import {
  addDoc, collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getDocs,
  getFirestore, serverTimestamp, setDoc, Timestamp as ClientTimestamp, updateDoc,
} from "firebase/firestore";

const require = createRequire(new URL("../../functions/package.json", import.meta.url));
const { initializeApp: initAdmin } = require("firebase-admin/app");
const { getAuth: getAdminAuth } = require("firebase-admin/auth");
const { getFirestore: getAdminDb, Timestamp } = require("firebase-admin/firestore");
const { cleanupExpired } = require("./lib/cleanup.js");

const PROJECT = "demo-ourchat";
const HOUR = 3600_000;
assert.ok(process.env.FIRESTORE_EMULATOR_HOST, "Refusing to run outside the emulator");

const adminApp = initAdmin({ projectId: PROJECT }, "admin");
const adminDb = getAdminDb(adminApp);
const adminAuth = getAdminAuth(adminApp);

const clients = [];
async function clientFor(email) {
  const app = initClient({ apiKey: "demo-key", projectId: PROJECT }, `c-${email}-${clients.length}`);
  clients.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  if (email) await signInWithEmailAndPassword(auth, email, "test-password-123!");
  return { db, auth };
}

const denied = (p) => assert.rejects(p, (e) => e.code === "permission-denied");

async function clearMessages() {
  const all = await adminDb.collection("messages").get();
  await Promise.all(all.docs.map((d) => d.ref.delete()));
}

before(async () => {
  for (const [uid, email] of [["test-romeo", "romeo@test.dev"], ["test-juliet", "juliet@test.dev"], ["test-intruder", "intruder@test.dev"]]) {
    await adminAuth.createUser({ uid, email, password: "test-password-123!" }).catch(() => undefined);
  }
});

after(async () => {
  await Promise.all(clients.map((a) => deleteApp(a)));
});

describe("security rules (draft)", () => {
  let romeo, juliet, intruder, anon;
  before(async () => {
    await clearMessages();
    romeo = await clientFor("romeo@test.dev");
    juliet = await clientFor("juliet@test.dev");
    intruder = await clientFor("intruder@test.dev");
    anon = await clientFor(null);
  });

  const v2 = (over = {}) => ({
    sender: "romeo@test.dev", text: "hello", replyTo: null, timestamp: serverTimestamp(), star: false,
    senderUid: "test-romeo", type: "text", schemaVersion: 2, ...over,
  });

  it("lets the new app create a message", async () => {
    await setDoc(doc(romeo.db, "messages", "AAAAAAAAAAAAAAAAAAA1"), v2());
  });

  it("lets the OLD app create a message, exactly as it writes today", async () => {
    await addDoc(collection(juliet.db, "messages"), {
      sender: "juliet@test.dev", text: "from the old app", replyTo: null, timestamp: serverTimestamp(), star: false,
    });
  });

  it("lets a reply carry a preview", async () => {
    await setDoc(doc(juliet.db, "messages", "AAAAAAAAAAAAAAAAAAA2"), {
      ...v2({ sender: "juliet@test.dev", senderUid: "test-juliet", text: "reply" }),
      replyTo: "AAAAAAAAAAAAAAAAAAA1", replyPreview: { text: "hello", sender: "romeo@test.dev" },
    });
  });

  it("lets members read everything", async () => {
    const snap = await getDocs(collection(romeo.db, "messages"));
    assert.equal(snap.size, 3);
  });

  it("keeps everyone else out", async () => {
    await denied(getDocs(collection(intruder.db, "messages")));
    await denied(getDocs(collection(anon.db, "messages")));
    await denied(addDoc(collection(intruder.db, "messages"), { sender: "x", text: "x", replyTo: null, timestamp: serverTimestamp(), star: false }));
    await denied(getDoc(doc(intruder.db, "other", "x")));
  });

  it("refuses spoofed senders, pre-starred, back-dated and malformed messages", async () => {
    await denied(setDoc(doc(romeo.db, "messages", "BAD1"), v2({ senderUid: "test-juliet" })));
    await denied(setDoc(doc(romeo.db, "messages", "BAD2"), v2({ star: true })));
    await denied(setDoc(doc(romeo.db, "messages", "BAD3"), v2({ timestamp: ClientTimestamp.fromMillis(Date.now() - 48 * HOUR) })));
    await denied(setDoc(doc(romeo.db, "messages", "BAD4"), v2({ text: "" })));
    await denied(setDoc(doc(romeo.db, "messages", "BAD5"), v2({ unexpected: 1 })));
  });

  it("lets either person star, unstar and caption", async () => {
    const ref = doc(juliet.db, "messages", "AAAAAAAAAAAAAAAAAAA1");
    await updateDoc(ref, { star: true });
    await updateDoc(ref, { caption: "our first" });
    await updateDoc(ref, { star: false });
  });

  it("refuses edits to text, sender or time", async () => {
    const ref = doc(juliet.db, "messages", "AAAAAAAAAAAAAAAAAAA1");
    await denied(updateDoc(ref, { text: "changed" }));
    await denied(updateDoc(ref, { sender: "someone" }));
    await denied(updateDoc(ref, { star: "yes" }));
  });

  it("refuses all deletes from the app", async () => {
    await denied(deleteDoc(doc(romeo.db, "messages", "AAAAAAAAAAAAAAAAAAA1")));
    await denied(deleteDoc(doc(juliet.db, "messages", "AAAAAAAAAAAAAAAAAAA2")));
  });

  after(async () => {
    for (const c of [romeo, juliet, intruder]) await signOut(c.auth);
  });
});

describe("cleanup: the 24-hour rule", () => {
  const now = Date.now();
  const seed = async () => {
    await clearMessages();
    const at = (h) => Timestamp.fromMillis(now - h * HOUR);
    const docs = {
      oldPlain: { text: "a", sender: "r", timestamp: at(25), star: false },
      oldStarred: { text: "b", sender: "r", timestamp: at(25), star: true },
      fresh: { text: "c", sender: "r", timestamp: at(23), star: false },
      freshStarred: { text: "d", sender: "r", timestamp: at(1), star: true },
      oldStarString: { text: "e", sender: "r", timestamp: at(30), star: "true" },
      oldNoStar: { text: "f", sender: "r", timestamp: at(100) },
      oldMedia: { text: "Photo", sender: "r", timestamp: at(26), star: false, media: { path: "media/oldMedia/x.jpg" } },
      veryOldStarred: { text: "g", sender: "r", timestamp: at(24 * 400), star: true },
    };
    for (const [id, data] of Object.entries(docs)) await adminDb.doc(`messages/${id}`).set(data);
  };
  const ids = async () => (await adminDb.collection("messages").get()).docs.map((d) => d.id).sort();

  it("dry run reports and deletes nothing", async () => {
    await seed();
    const r = await cleanupExpired(adminDb, now, { dryRun: true });
    assert.equal(r.deleted, 4);
    assert.equal(r.keptStarred, 2);
    assert.equal((await ids()).length, 8);
  });

  it("deletes only unstarred messages older than 24 hours, and their media", async () => {
    await seed();
    const media = [];
    const r = await cleanupExpired(adminDb, now, { deleteMedia: async (id) => { media.push(id); } });
    assert.equal(r.deleted, 4);
    assert.deepEqual(await ids(), ["fresh", "freshStarred", "oldStarred", "veryOldStarred"]);
    assert.deepEqual(media, ["oldMedia"]);
  });

  it("never returns message text in its result", async () => {
    await seed();
    const r = await cleanupExpired(adminDb, now, { dryRun: true });
    assert.ok(!JSON.stringify(r).includes("\"text\""));
  });

  it("does nothing when nothing is expired", async () => {
    await clearMessages();
    const r = await cleanupExpired(adminDb, now);
    assert.equal(r.deleted, 0);
  });
});
