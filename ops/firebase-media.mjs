// Turns on photos, videos, documents and snaps for the live project.
//   1. sets up Firebase Storage if it isn't there yet
//   2. publishes storage rules: only the two accounts
//   3. updates the message rules so messages can carry media
// It never reads, changes or deletes a message, an account or a password.
// Nothing changes until you type YES. Run in Google Cloud Shell, from the repo:
//   node ops/firebase-media.mjs
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";

const P = "ourchat-5b2e1";
const EXPECTED_BUCKET = "ourchat-5b2e1.firebasestorage.app"; // what the app is configured with
const LOCATION = "US-CENTRAL1"; // inside the free allowance
const RULES = "https://firebaserules.googleapis.com/v1";
const STORAGE = `https://firebasestorage.googleapis.com/v1alpha/projects/${P}/defaultBucket`;
const sh = (...args) => execFileSync("gcloud", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const token = sh("auth", "print-access-token");

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, "x-goog-user-project": P, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(`${res.status} ${json.error?.message?.slice(0, 300) ?? ""}`), { status: res.status });
  return json;
}
const mask = (e = "") => e.replace(/^(.).*(@.*)$/, "$1***$2");

async function bucketName() {
  try {
    return (await api("GET", STORAGE)).bucket?.name?.split("/").pop() ?? null;
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

async function publish(release, fileName, content) {
  const name = `projects/${P}/releases/${release}`;
  const set = await api("POST", `${RULES}/projects/${P}/rulesets`, { source: { files: [{ name: fileName, content }] } });
  try {
    await api("PATCH", `${RULES}/${name}`, { release: { name, rulesetName: set.name } });
  } catch (e) {
    if (e.status !== 404) throw e;
    await api("POST", `${RULES}/projects/${P}/releases`, { name, rulesetName: set.name });
  }
  const live = await api("GET", `${RULES}/${name}`);
  if (live.rulesetName !== set.name) throw new Error(`${fileName}: the live rules are not the ones just published`);
}

async function main() {
  console.log("OURchat media setup");
  const users = (await api("POST", `https://identitytoolkit.googleapis.com/v1/projects/${P}/accounts:query`, { returnUserInfo: true })).userInfo ?? [];
  if (users.length !== 2 || users.some((u) => !/^[A-Za-z0-9_-]{6,128}$/.test(u.localId ?? ""))) throw new Error(`expected exactly 2 accounts, found ${users.length}`);
  const fill = (file) => {
    const text = readFileSync(new URL(`../firebase/${file}`, import.meta.url), "utf8")
      .replace("'ROMEO_UID_PLACEHOLDER'", `'${users[0].localId}'`)
      .replace("'JULIET_UID_PLACEHOLDER'", `'${users[1].localId}'`);
    if (text.includes("PLACEHOLDER")) throw new Error(`${file}: the user ids were not filled in`);
    return text;
  };
  const messageRules = fill("firestore.rules");
  const storageRules = fill("storage.rules");

  const current = await api("GET", `${RULES}/projects/${P}/releases/cloud.firestore`);
  const old = (await api("GET", `${RULES}/${current.rulesetName}`)).source.files[0].content;
  const saved = join(homedir(), `ourchat-old-rules-${new Date().toISOString().replace(/[:.]/g, "-")}.txt`);
  writeFileSync(saved, old, { mode: 0o600, flag: "wx" });
  console.log(`  current message rules saved: ${saved}`);

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`\nThis will:\n  - set up Firebase file storage (free up to 5 GB, then about $0.02 per GB a month)\n  - let only ${users.map((u) => mask(u.email)).join(" and ")} add or see files\n  - let messages carry photos, videos, documents and snaps\nType YES to go ahead: `);
  rl.close();
  if (answer.trim() !== "YES") return console.log("Stopped. Nothing was changed.");

  sh("services", "enable", "firebasestorage.googleapis.com", "storage.googleapis.com", "--project", P);
  let bucket = await bucketName();
  if (!bucket) {
    try {
      await api("POST", STORAGE, { location: LOCATION });
      for (let i = 0; i < 10 && !(bucket = await bucketName()); i++) await new Promise((r) => setTimeout(r, 3000));
    } catch (e) {
      throw new Error(`could not create the storage: ${e.message}\n  Do it by hand: open https://console.firebase.google.com/project/${P}/storage , click "Get started", choose US-CENTRAL1 and production mode, then run this again.`);
    }
    if (!bucket) throw new Error("the storage is still being set up. Wait a minute and run this again.");
  }
  console.log(`  DONE  file storage: ${bucket}`);

  await publish(`firebase.storage/${bucket}`, "storage.rules", storageRules);
  console.log("  DONE  storage rules are live");
  await publish("cloud.firestore", "firestore.rules", messageRules);
  console.log("  DONE  message rules are live");

  // No sign-in, so this has to be refused.
  const probe = await fetch(`https://firebasestorage.googleapis.com/v0/b/${bucket}/o/media%2Fprobe%2Fprobe.jpg`);
  console.log(`  strangers are refused: ${probe.status === 401 || probe.status === 403 ? "yes" : `not confirmed yet (${probe.status})`}`);
  if (bucket !== EXPECTED_BUCKET) console.log(`  NOTE  the app expects ${EXPECTED_BUCKET}. Tell Claude about this line.`);
  console.log(`\nFinished. Copy everything from "OURchat media setup" down to here.`);
}
main().catch((e) => {
  console.log(`\nSTOPPED: ${e.message}\nLines marked DONE above took effect; nothing after them did. Paste this to Claude.`);
  process.exitCode = 1;
});
