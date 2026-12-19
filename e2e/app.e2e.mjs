// End-to-end check of the real app against the local Firebase emulators.
// Never touches production. Run:  npm run test:e2e
// Needs Playwright with Chromium available (NODE_PATH pointing at it is fine).
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { createServer } from "vite";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const fnRequire = createRequire(new URL("../functions/package.json", import.meta.url));
const { initializeApp } = fnRequire("firebase-admin/app");
const { getAuth } = fnRequire("firebase-admin/auth");
const { getFirestore, Timestamp, FieldValue } = fnRequire("firebase-admin/firestore");

assert.ok(process.env.FIRESTORE_EMULATOR_HOST, "Refusing to run outside the emulator");
const SHOTS = process.env.SCREENSHOT_DIR || "e2e/.screens";
mkdirSync(SHOTS, { recursive: true });

const HOUR = 3600_000;
const PW = "test-password-123!";
const admin = initializeApp({ projectId: "demo-ourchat" });
const db = getFirestore(admin);
const auth = getAuth(admin);

for (const [uid, email] of [["test-romeo", "romeo@test.dev"], ["test-juliet", "juliet@test.dev"]]) {
  await auth.createUser({ uid, email, password: PW }).catch(() => undefined);
}

// Seed history the way the OLD app wrote it.
const existing = await db.collection("messages").get();
await Promise.all(existing.docs.map((d) => d.ref.delete()));
const at = (h) => Timestamp.fromMillis(Date.now() - h * HOUR);
await db.doc("messages/AAAAAAAAAAAAAAAAAAA1").set({ sender: "juliet@test.dev", text: "Remember the night on the terrace? 🌙", replyTo: null, timestamp: at(24 * 40), star: true });
await db.doc("messages/AAAAAAAAAAAAAAAAAAA2").set({ sender: "romeo@test.dev", text: "Every single second of it.", replyTo: "AAAAAAAAAAAAAAAAAAA1", timestamp: at(24 * 40 - 0.1), star: true });
await db.doc("messages/AAAAAAAAAAAAAAAAAAA3").set({ sender: "juliet@test.dev", text: "Dinner at 8? I booked the little place by the river.", replyTo: null, timestamp: at(20), star: false });
await db.doc("messages/AAAAAAAAAAAAAAAAAAA4").set({ sender: "romeo@test.dev", text: "Yes! Wouldn't miss it.", replyTo: null, timestamp: at(19.9), star: false });
await db.doc("messages/AAAAAAAAAAAAAAAAAAA5").set({ senderId: "test-juliet", content: "Written by the old hook shape", type: "text", read: false, replyTo: "Yes! Wouldn't miss it.", timestamp: at(2), star: false });
await db.doc("messages/AAAAAAAAAAAAAAAAAAA6").set({ sender: "juliet@test.dev", text: "Good morning, sleepyhead ☀️", replyTo: null, timestamp: at(0.5), star: false });

process.env.VITE_USE_EMULATORS = "true";
process.env.REACT_APP_FIREBASE_PROJECT_ID = "demo-ourchat";
process.env.REACT_APP_FIREBASE_API_KEY = "demo-key";
const server = await createServer({
  logLevel: "error",
  server: { port: 5174, strictPort: true, host: "127.0.0.1" },
  mode: "development",
});
await server.listen();
const BASE = "http://127.0.0.1:5174";

const browser = await chromium.launch();
const errors = [];
let step = "start";
const log = (s) => { step = s; console.log("•", s); };

try {
  // ---------- Login page ----------
  log("login page renders (desktop + phone)");
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2 });
  const page = await desktop.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|pwnedpasswords/.test(m.text()) && errors.push(m.text()));
  await page.goto(BASE + "/");
  await page.getByRole("heading", { name: /Welcome back/ }).waitFor();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${SHOTS}/01-login-desktop.png` });

  const phone = await browser.newContext({ ...require("playwright").devices["iPhone 15"] });
  const p2 = await phone.newPage();
  await p2.goto(BASE + "/");
  await p2.getByRole("heading", { name: /Welcome back/ }).waitFor();
  await p2.waitForTimeout(900);
  await p2.screenshot({ path: `${SHOTS}/02-login-phone.png` });

  // Correct autocomplete attributes so password managers save and suggest properly.
  assert.equal(await page.locator("#email").getAttribute("autocomplete"), "username");
  assert.equal(await page.locator('input[name="password"]').getAttribute("autocomplete"), "current-password");

  log("wrong password shows a generic error");
  await page.fill("#email", "romeo@test.dev");
  await page.fill('input[name="password"]', "nope-nope-nope");
  await page.getByRole("button", { name: /Sign in/ }).click();
  await page.getByRole("alert").filter({ hasText: "don't match" }).waitFor();

  log("sign in");
  await page.fill('input[name="password"]', PW);
  await page.getByRole("button", { name: /Sign in/ }).click();
  await page.waitForURL("**/chat");

  // ---------- Chat ----------
  log("history from both old shapes renders, partner name derived");
  await page.getByText("Dinner at 8?").waitFor();
  await page.getByText("Written by the old hook shape").waitFor();
  await page.getByRole("heading", { name: "Juliet" }).waitFor();
  // Old-shape reply (by id) shows the quoted original.
  assert.ok(await page.locator("#m-AAAAAAAAAAAAAAAAAAA2").getByText("Remember the night").isVisible());
  // Shape-B reply (quoted text) shows too.
  assert.ok(await page.locator("#m-AAAAAAAAAAAAAAAAAAA5").getByText("Wouldn't miss it").isVisible());
  // Romeo's own old message (no uid, matched by label) is on the right side.
  const mineBox = await page.locator("#m-AAAAAAAAAAAAAAAAAAA4 p").boundingBox();
  const theirsBox = await page.locator("#m-AAAAAAAAAAAAAAAAAAA3 p").boundingBox();
  assert.ok(mineBox.x > theirsBox.x, "own messages sit on the right");

  log("send a message: written in the shape the old app reads");
  await page.fill("#composer", "Running 5 minutes late, save me a seat 💛");
  await page.keyboard.press("Enter");
  await page.getByText("Running 5 minutes late").waitFor();
  let sent;
  for (let i = 0; i < 30 && !sent; i++) {
    const q = await db.collection("messages").where("text", "==", "Running 5 minutes late, save me a seat 💛").get();
    sent = q.docs[0]?.data();
    if (!sent) await page.waitForTimeout(200);
  }
  assert.ok(sent, "message reached the server");
  assert.equal(sent.sender, "romeo@test.dev");
  assert.equal(sent.star, false);
  assert.equal(sent.replyTo, null);
  assert.equal(sent.senderUid, "test-romeo");
  assert.ok(sent.timestamp instanceof Timestamp);

  log("reply to a message");
  await page.locator("#m-AAAAAAAAAAAAAAAAAAA6 [role=button]").first().click();
  await page.locator("#m-AAAAAAAAAAAAAAAAAAA6").getByRole("button", { name: "Reply" }).click();
  await page.getByText("Replying to Juliet").waitFor();
  await page.fill("#composer", "Morning! ☕");
  await page.getByRole("button", { name: "Send" }).click();
  await page.waitForTimeout(800);
  const reply = (await db.collection("messages").where("text", "==", "Morning! ☕").get()).docs[0].data();
  assert.equal(reply.replyTo, "AAAAAAAAAAAAAAAAAAA6");
  assert.equal(reply.replyPreview.text, "Good morning, sleepyhead ☀️");

  log("star to keep via the timer chip");
  await page.locator("#m-AAAAAAAAAAAAAAAAAAA3").getByRole("button", { name: /Tap to keep/ }).click();
  await page.locator("#m-AAAAAAAAAAAAAAAAAAA3").getByRole("button", { name: /Kept forever/ }).waitFor();
  assert.equal((await db.doc("messages/AAAAAAAAAAAAAAAAAAA3").get()).data().star, true);

  log("a message from the other side arrives live");
  await db.collection("messages").add({ sender: "juliet@test.dev", text: "See you soon 😘", replyTo: null, timestamp: FieldValue.serverTimestamp(), star: false });
  await page.getByText("See you soon 😘").waitFor();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/03-chat-desktop.png` });

  log("offline send is queued, then delivered (zero loss)");
  await desktop.setOffline(true);
  await page.fill("#composer", "Sent while offline");
  await page.keyboard.press("Enter");
  await page.locator("text=Sending…").first().waitFor();
  await page.waitForTimeout(500);
  assert.equal((await db.collection("messages").where("text", "==", "Sent while offline").get()).size, 0);
  await desktop.setOffline(false);
  let delivered = 0;
  for (let i = 0; i < 60 && !delivered; i++) {
    delivered = (await db.collection("messages").where("text", "==", "Sent while offline").get()).size;
    if (!delivered) await page.waitForTimeout(250);
  }
  assert.equal(delivered, 1, "queued message delivered exactly once");

  // ---------- Memories ----------
  log("memories: unstarring an old message asks first");
  await page.getByRole("link", { name: /Memories/ }).click();
  await page.getByText("messages kept forever").waitFor();
  await page.getByRole("heading", { name: /Disappearing soon/ }).waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/04-memories.png` });
  await page.getByRole("article").filter({ hasText: "Remember the night" }).getByRole("button", { name: "Unstar" }).click();
  await page.getByRole("alertdialog").getByText("Let this one go?").waitFor();
  await page.screenshot({ path: `${SHOTS}/05-unstar-confirm.png` });
  await page.getByRole("button", { name: "Keep it" }).click();
  assert.equal((await db.doc("messages/AAAAAAAAAAAAAAAAAAA1").get()).data().star, true, "still starred after cancel");

  log("memories: add a note");
  await page.getByRole("article").filter({ hasText: "Every single second" }).getByRole("button", { name: "Add a note" }).click();
  await page.getByPlaceholder("Why this one matters…").fill("Our first anniversary");
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByText("“Our first anniversary”").waitFor();

  // ---------- Settings ----------
  log("settings: theme + password rules");
  await page.getByRole("link", { name: "Back to chat" }).click();
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Love" }).click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "love");
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/06-settings-love.png`, fullPage: true });

  await page.fill('input[name="current-password"]', PW);
  await page.fill('input[name="new-password"]', "romeo12345678");
  await page.fill('input[name="confirm-password"]', "romeo12345678");
  await page.getByRole("button", { name: /Change password/ }).click();
  await page.getByRole("alert").waitFor();

  const NEWPW = "violet-Harbor-71-tide!";
  await page.fill('input[name="new-password"]', NEWPW);
  await page.fill('input[name="confirm-password"]', NEWPW);
  await page.getByRole("button", { name: /Change password/ }).click();
  await page.getByText("Password changed.", { exact: true }).waitFor({ timeout: 15000 });

  log("theme persists, then log out and sign in with the new password");
  await page.getByRole("button", { name: "Midnight" }).click();
  await page.getByRole("button", { name: /Log out/ }).click();
  await page.waitForURL(BASE + "/");
  await page.getByRole("heading", { name: /Welcome back/ }).waitFor();
  await page.fill("#email", "romeo@test.dev");
  await page.fill('input[name="password"]', NEWPW);
  await page.getByRole("button", { name: /Sign in/ }).click();
  await page.waitForURL("**/chat");
  await page.getByText("Sent while offline").waitFor();

  log("phone layout");
  const phonePage = await phone.newPage();
  await phonePage.goto(BASE + "/");
  await phonePage.fill("#email", "juliet@test.dev");
  await phonePage.fill('input[name="password"]', PW);
  await phonePage.getByRole("button", { name: /Sign in/ }).click();
  await phonePage.waitForURL("**/chat");
  await phonePage.getByText("Sent while offline").waitFor();
  await phonePage.waitForTimeout(500);
  await phonePage.screenshot({ path: `${SHOTS}/07-chat-phone.png` });
  // Juliet sees Romeo's new-app message on the left (it's not hers).
  const jb = await phonePage.getByText("Sent while offline").boundingBox();
  assert.ok(jb.x < 150, "other person's message on the left");

  // ---------- Nothing was deleted by the app ----------
  log("the app deleted nothing");
  const all = (await db.collection("messages").get()).docs.map((d) => d.id);
  for (const id of ["AAAAAAAAAAAAAAAAAAA1", "AAAAAAAAAAAAAAAAAAA2", "AAAAAAAAAAAAAAAAAAA3", "AAAAAAAAAAAAAAAAAAA4", "AAAAAAAAAAAAAAAAAAA5", "AAAAAAAAAAAAAAAAAAA6"]) {
    assert.ok(all.includes(id), `seeded ${id} still present`);
  }

  assert.deepEqual(errors, [], "no page errors");
  console.log("\nE2E PASSED");
} catch (err) {
  console.error(`\nE2E FAILED at step: ${step}\n`, err);
  try { await (await browser.contexts()[0]?.pages())?.[0]?.screenshot({ path: `${SHOTS}/failure.png` }); } catch {}
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}
