// Changes the login emails of the two existing accounts, in place.
// Accounts, passwords and messages stay. The old email is kept as the account's
// name, because the app recognises messages sent before the rebuild by it.
// Nothing changes until you type YES. Run in Google Cloud Shell:
//   node ops/firebase-emails.mjs
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const P = "ourchat-5b2e1";
const IDENTITY = `https://identitytoolkit.googleapis.com/v1/projects/${P}/accounts`;
const token = execFileSync("gcloud", ["auth", "print-access-token"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

async function api(action, body) {
  const res = await fetch(`${IDENTITY}:${action}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "x-goog-user-project": P, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status} ${json.error?.message?.slice(0, 200) ?? ""}`);
  return json;
}
const list = async () => (await api("query", { returnUserInfo: true })).userInfo ?? [];
const mask = (e = "") => e.replace(/^(.).*(@.*)$/, "$1***$2");

const rl = createInterface({ input: process.stdin });
const lines = rl[Symbol.asyncIterator]();
const ask = async (q) => {
  process.stdout.write(q);
  return ((await lines.next()).value ?? "").trim();
};

async function main() {
  console.log("OURchat login emails");
  const users = await list();
  if (users.length !== 2 || users.some((u) => !u.localId || !u.email)) throw new Error(`expected exactly 2 accounts, found ${users.length}`);

  const changes = [];
  for (const u of users) {
    const known = u.displayName || u.email; // how old messages name this person
    const email = (await ask(`\nAccount ${mask(known)}${known !== u.email ? ` (login now ${mask(u.email)})` : ""}\n  New login email, or just Enter to leave it: `)).toLowerCase();
    if (!email || email === u.email.toLowerCase()) continue;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("that doesn't look like an email address");
    changes.push({ u, email, known });
  }
  if (!changes.length) return console.log("\nNothing to change.");
  const after = users.map((u) => changes.find((c) => c.u === u)?.email ?? u.email.toLowerCase());
  if (after[0] === after[1]) throw new Error("both accounts would have the same email");
  if (changes.some((c) => users.some((u) => u.email.toLowerCase() === c.email))) throw new Error("that email is already used by the other account");

  console.log("\nCheck every letter. Password reset links will go to these addresses:");
  for (const c of changes) console.log(`  ${mask(c.known)}  ->  ${c.email}`);
  if (await ask("Passwords and messages stay the same.\nType YES to go ahead: ") !== "YES") return console.log("Stopped. Nothing was changed.");

  const saved = join(homedir(), `ourchat-old-emails-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  writeFileSync(saved, JSON.stringify(users.map(({ localId, email, displayName }) => ({ localId, email, displayName: displayName ?? null })), null, 2), { mode: 0o600, flag: "wx" });
  for (const c of changes) {
    await api("update", { localId: c.u.localId, email: c.email, displayName: c.known, emailVerified: false });
    const now = (await list()).find((u) => u.localId === c.u.localId);
    if (now?.email !== c.email || now?.displayName !== c.known) throw new Error(`${mask(c.known)}: the change did not stick`);
    console.log(`  DONE  ${mask(c.known)} now signs in as ${mask(c.email)}`);
  }
  console.log(`  old emails saved: ${saved}\n\nFinished. Copy the DONE lines to Claude.`);
}
main().catch((e) => {
  console.log(`\nSTOPPED: ${e.message}\nLines marked DONE above took effect; nothing after them did. Paste this to Claude.`);
  process.exitCode = 1;
}).finally(() => rl.close());
