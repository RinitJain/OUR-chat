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

const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
const until = async (what, fn) => {
  for (let i = 0; i < 80; i++) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`timed out: ${what}`);
};
const find = (test) => async () => (await db.collection("messages").get()).docs.find((d) => test(d.data()));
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
  await page.getByText("kept forever").waitFor();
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

  // ---------- Photos, documents, videos, snaps ----------
  const big = await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 3000; c.height = 2000;
    const x = c.getContext("2d");
    const g = x.createLinearGradient(0, 0, 3000, 2000);
    g.addColorStop(0, "#f97316"); g.addColorStop(0.5, "#db2777"); g.addColorStop(1, "#1e1b4b");
    x.fillStyle = g; x.fillRect(0, 0, 3000, 2000);
    x.fillStyle = "#fde68a"; x.beginPath(); x.arc(2100, 900, 260, 0, 7); x.fill();
    return c.toDataURL("image/jpeg", 0.9).split(",")[1];
  });

  log("photo: preview, note, upload, shrink, shows on the other phone");
  await page.getByTestId("pick-media").setInputFiles({ name: "beach.jpg", mimeType: "image/jpeg", buffer: Buffer.from(big, "base64") });
  await page.getByRole("dialog", { name: "Preview" }).getByRole("img").waitFor();
  await page.getByLabel("Note").fill("That sunset");
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/08-photo-preview.png` });
  await page.getByRole("dialog").getByRole("button", { name: "Send", exact: true }).click();
  const photoDoc = await until("photo message", find((d) => d.text === "That sunset"));
  const pm = photoDoc.data();
  assert.equal(pm.type, "image");
  assert.equal(pm.media.width, 1600);
  assert.ok(pm.media.thumbPath.startsWith(`media/${photoDoc.id}/`));
  assert.ok(!pm.snap);
  const onPhone = phonePage.locator(`#m-${photoDoc.id}`);
  await onPhone.locator('button[aria-label="Open photo"]').click();
  const full = phonePage.getByRole("dialog", { name: "Photo" }).getByRole("img");
  await full.waitFor();
  await until("full photo decoded", () => full.evaluate((i) => i.naturalWidth === 1600));
  await phonePage.screenshot({ path: `${SHOTS}/09-viewer-phone.png` });
  await phonePage.getByRole("button", { name: "Star to keep" }).last().click();
  await until("photo starred", async () => (await photoDoc.ref.get()).data().star === true);
  await phonePage.keyboard.press("Escape");
  await phonePage.getByRole("dialog").waitFor({ state: "detached" });

  log("document: name kept, downloadable");
  await page.getByTestId("pick-file").setInputFiles({ name: "Trip plan.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 test") });
  await page.getByRole("dialog").getByText("Trip plan.pdf").waitFor();
  await page.getByRole("dialog").getByRole("button", { name: "Send", exact: true }).click();
  await until("document message", find((d) => d.media?.name === "Trip plan.pdf" && d.type === "file"));
  const link = phonePage.getByRole("link", { name: "Download Trip plan.pdf" });
  await link.waitFor();
  const got = await fetch(await link.getAttribute("href"));
  assert.equal(await got.text(), "%PDF-1.4 test");
  assert.match(got.headers.get("content-disposition") ?? "", /attachment/);

  log("camera snap: photo, view once by default");
  await page.getByRole("button", { name: "Open camera" }).click();
  const shutter = page.getByRole("button", { name: /Take photo/ });
  await shutter.waitFor();
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${SHOTS}/10-camera.png` });
  await shutter.click();
  await page.getByRole("switch", { name: /View once on/ }).waitFor();
  await page.getByLabel("Note").fill("peekaboo");
  await page.getByRole("button", { name: "Send snap" }).click();
  const snapDoc = await until("snap message", find((d) => d.snap === true && d.text === "peekaboo"));
  await page.locator(`#m-${snapDoc.id}`).getByText("Delivered").waitFor();
  assert.equal(await page.locator(`#m-${snapDoc.id}`).getByText("peekaboo").count(), 0, "note hidden in chat");

  log("receiver opens it from the ring, once");
  await phonePage.getByRole("button", { name: "View 1 new snap" }).waitFor();
  await phonePage.waitForTimeout(400);
  await phonePage.screenshot({ path: `${SHOTS}/11-chat-media-phone.png` });
  assert.ok(!(await snapDoc.ref.get()).data().openedAt, "not opened before viewing");
  await phonePage.getByRole("button", { name: "View 1 new snap" }).click();
  await phonePage.getByText("peekaboo").waitFor();
  await until("snap marked opened", async () => (await snapDoc.ref.get()).data().openedAt);
  await phonePage.screenshot({ path: `${SHOTS}/12-snap-phone.png` });
  await phonePage.getByRole("button", { name: "Close" }).click();
  await phonePage.locator(`#m-${snapDoc.id}`).getByText("Opened").waitFor();
  assert.equal(await phonePage.locator(`#m-${snapDoc.id} button`, { hasText: "Tap to view" }).count(), 0, "can't be opened again");
  await page.locator(`#m-${snapDoc.id}`).getByText("Opened").waitFor();

  log("hold for a video snap; receiver saves it to Memories");
  await page.getByRole("button", { name: "Open camera" }).click();
  await shutter.waitFor();
  await page.waitForTimeout(700);
  const sb = await shutter.boundingBox();
  await page.mouse.move(sb.x + 30, sb.y + 30);
  await page.mouse.down();
  await page.waitForTimeout(2200);
  await page.mouse.up();
  await page.getByRole("button", { name: "Send snap" }).click({ timeout: 15000 });
  const vidDoc = await until("video snap", find((d) => d.snap === true && d.type === "video"));
  assert.ok(vidDoc.data().media.durationSec > 0.5, "duration recorded");
  await phonePage.locator(`#m-${vidDoc.id} button`, { hasText: "Tap to view" }).click();
  const playBtn = phonePage.getByRole("button", { name: "Play snap" });
  const saveBtn = phonePage.getByRole("button", { name: "Save to Memories" });
  await playBtn.or(saveBtn).first().waitFor();
  if (await playBtn.isVisible()) await playBtn.click();
  await saveBtn.click();
  await until("video snap kept", async () => (await vidDoc.ref.get()).data().star === true);
  await phonePage.getByRole("dialog").waitFor({ state: "detached", timeout: 15000 });

  log("offline photo waits on the device, survives a reload, arrives once");
  await page.route("**/v0/b/**", (r) => r.abort());
  await page.getByTestId("pick-media").setInputFiles({ name: "later.jpg", mimeType: "image/jpeg", buffer: Buffer.from(big, "base64") });
  await page.getByLabel("Note").fill("Sent later");
  await page.getByRole("dialog").getByRole("button", { name: "Send", exact: true }).click();
  await page.getByRole("progressbar").waitFor();
  await page.waitForTimeout(600);
  assert.equal(await find((d) => d.text === "Sent later")(), undefined);
  // Logging out now has to warn, and a cancelled upload must never arrive.
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: /Log out/ }).click();
  await page.getByRole("alertdialog").getByText("haven't sent yet").waitFor();
  await page.getByRole("button", { name: "Stay" }).click();
  await page.getByRole("link", { name: "Back to chat" }).click();
  await page.getByTestId("pick-media").setInputFiles({ name: "cancelled.jpg", mimeType: "image/jpeg", buffer: Buffer.from(big, "base64") });
  await page.getByLabel("Note").fill("Never sent");
  await page.getByRole("dialog").getByRole("button", { name: "Send", exact: true }).click();
  await page.getByRole("button", { name: "Cancel cancelled.jpg" }).click();
  await page.unroute("**/v0/b/**");
  await page.reload();
  await until("resumed upload", find((d) => d.text === "Sent later"));
  await page.getByRole("progressbar").waitFor({ state: "detached" });
  await page.reload();
  await page.getByText("Sent later").waitFor();
  await page.waitForTimeout(800);
  assert.equal((await db.collection("messages").where("text", "==", "Sent later").get()).size, 1);
  assert.equal((await db.collection("messages").where("text", "==", "Never sent").get()).size, 0);

  log("memories: grid, feed, viewer");
  await phonePage.getByRole("link", { name: /Memories/ }).click();
  await phonePage.getByRole("tab", { name: "Grid", selected: true }).waitFor();
  assert.equal(await phonePage.getByRole("button", { name: /Open photo|Play video/ }).count() >= 2, true);
  await phonePage.waitForTimeout(800);
  await phonePage.screenshot({ path: `${SHOTS}/13-memories-grid-phone.png` });
  await phonePage.getByRole("tab", { name: "Feed" }).click();
  await phonePage.getByText("That sunset").first().waitFor();
  await phonePage.waitForTimeout(600);
  await phonePage.screenshot({ path: `${SHOTS}/14-memories-feed-phone.png` });
  await phonePage.getByRole("tab", { name: "Notes" }).click();
  await phonePage.getByText("Remember the night on the terrace?").waitFor();
  log("unstarring a saved snap asks first");
  await phonePage.getByRole("tab", { name: "Grid" }).click();
  await phonePage.locator('button[aria-label="Play video"]').first().click();
  await phonePage.getByRole("button", { name: "Unstar" }).last().click();
  await phonePage.getByRole("alertdialog").getByText("Let this snap go?").waitFor();
  await phonePage.getByRole("button", { name: "Keep it" }).click();
  assert.equal((await vidDoc.ref.get()).data().star, true);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/15-chat-media-desktop.png` });

  log("changing the login email keeps the account, password and history");
  await auth.updateUser("test-juliet", { email: "new.inbox@test.dev", displayName: "juliet@test.dev" });
  const moved = await (await browser.newContext({ viewport: { width: 1280, height: 820 } })).newPage();
  await moved.goto(BASE + "/");
  await moved.getByLabel("Email").fill("new.inbox@test.dev");
  await moved.getByLabel("Password", { exact: true }).fill(PW);
  await moved.keyboard.press("Enter");
  const oldOwn = moved.locator("#m-AAAAAAAAAAAAAAAAAAA1");
  await oldOwn.waitFor();
  const sideOf = async (l) => { const b = await l.locator("p").first().boundingBox(); return b.x > 640 ? "right" : "left"; };
  assert.equal(await sideOf(oldOwn), "right", "her old messages are still hers");
  assert.equal(await sideOf(moved.locator("#m-AAAAAAAAAAAAAAAAAAA2")), "left");
  await moved.getByLabel("Message", { exact: true }).fill("After the change");
  await moved.keyboard.press("Enter");
  const after = await until("message after change", find((d) => d.text === "After the change"));
  assert.equal(after.data().sender, "juliet@test.dev", "the old app still recognises her");
  await page.getByText("Juliet", { exact: true }).first().waitFor();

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
