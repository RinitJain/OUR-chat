// READ-ONLY check of the live Firebase project, plus a local message backup.
// Run in Google Cloud Shell (https://shell.cloud.google.com):  node firebase-check.mjs
// It changes nothing in Firebase. The report never prints message text or
// full email addresses. The backup stays in your own Cloud Shell home folder.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const P = "ourchat-5b2e1";
const HOUR = 3600_000;
const token = execFileSync("gcloud", ["auth", "print-access-token"], { encoding: "utf8" }).trim();

async function api(url, body) {
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, "x-goog-user-project": P, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status} ${json.error?.message?.split("\n")[0].slice(0, 160) ?? ""}`);
  return json;
}
async function section(title, fn) {
  console.log(`\n== ${title}`);
  try { await fn(); } catch (e) { console.log(`  COULD NOT CHECK: ${e.message}`); process.exitCode = 1; }
}
const mask = (e = "") => e.replace(/^(.).*(@.*)$/, "$1***$2") || "(no email)";
const day = (ms) => (ms ? new Date(Number(ms)).toISOString().slice(0, 10) : "never");

console.log(`OURchat Firebase check  ${new Date().toISOString()}  (read-only)`);

await section("Messages and backup", async () => {
  const base = `https://firestore.googleapis.com/v1/projects/${P}/databases/(default)/documents`;
  const docs = [];
  let page = "";
  do {
    const r = await api(`${base}/messages?pageSize=300${page && `&pageToken=${encodeURIComponent(page)}`}`);
    docs.push(...(r.documents ?? []));
    page = r.nextPageToken ?? "";
  } while (page);

  const file = join(homedir(), `ourchat-backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  const text = JSON.stringify({ project: P, takenAt: new Date().toISOString(), count: docs.length, documents: docs }, null, 1);
  writeFileSync(file, text, { mode: 0o600, flag: "wx" });

  const now = Date.now();
  const time = (d) => Date.parse(d.fields?.timestamp?.timestampValue ?? "");
  const starred = docs.filter((d) => d.fields?.star?.booleanValue === true);
  const plain = docs.filter((d) => !starred.includes(d));
  const older = (h) => plain.filter((d) => now - time(d) > h * HOUR).length;
  const oldest = Math.min(...plain.map(time).filter(Number.isFinite));
  console.log(`  total ${docs.length}, starred ${starred.length}, unstarred ${plain.length}`);
  console.log(`  unstarred older than 24h: ${older(24)}  (the next cleanup would delete these)`);
  console.log(`  unstarred older than 31h: ${older(31)}  (should be 0 if cleanup is working)`);
  console.log(`  oldest unstarred: ${Number.isFinite(oldest) ? day(oldest) : "none"}`);
  console.log(`  without a normal timestamp: ${docs.filter((d) => !Number.isFinite(time(d))).length}`);
  console.log(`  field names in use: ${[...new Set(docs.flatMap((d) => Object.keys(d.fields ?? {})))].sort().join(", ")}`);
  console.log(`  backup saved: ${file}`);
  console.log(`  sha256 ${createHash("sha256").update(text).digest("hex")}`);
});

await section("Accounts", async () => {
  const r = await api(`https://identitytoolkit.googleapis.com/v1/projects/${P}/accounts:query`, { returnUserInfo: true });
  const users = r.userInfo ?? [];
  console.log(`  ${users.length} account(s) (expected 2)`);
  for (const u of users) {
    console.log(`  ${mask(u.email)}  verified:${!!u.emailVerified}  name set:${!!u.displayName}  last sign-in:${day(u.lastLoginAt)}${u.disabled ? "  DISABLED" : ""}`);
  }
});

await section("Sign-in settings", async () => {
  const c = await api(`https://identitytoolkit.googleapis.com/admin/v2/projects/${P}/config`);
  console.log(`  email/password enabled: ${!!c.signIn?.email?.enabled}`);
  console.log(`  strangers can create accounts: ${!c.client?.permissions?.disabledUserSignup}`);
  console.log(`  email enumeration protection: ${!!c.emailPrivacyConfig?.enableImprovedEmailPrivacy}`);
});

await section("Cleanup function", async () => {
  const r = await api(`https://cloudfunctions.googleapis.com/v1/projects/${P}/locations/-/functions`);
  const fns = r.functions ?? [];
  if (!fns.length) console.log("  no functions deployed");
  for (const f of fns) {
    const [, , , region, , name] = f.name.split("/");
    console.log(`  ${name}  ${region}  ${f.runtime}  ${f.status}  deployed ${f.updateTime?.slice(0, 10)}`);
  }
  for (const region of new Set(fns.map((f) => f.name.split("/")[3]))) {
    const j = await api(`https://cloudscheduler.googleapis.com/v1/projects/${P}/locations/${region}/jobs`);
    for (const job of j.jobs ?? []) {
      console.log(`  schedule ${job.name.split("/").pop()}  "${job.schedule}"  ${job.state}  last run ${job.lastAttemptTime ?? "never"}  error code ${job.status?.code ?? 0}`);
    }
  }
});

await section("Billing plan", async () => {
  const b = await api(`https://cloudbilling.googleapis.com/v1/projects/${P}/billingInfo`);
  console.log(`  ${b.billingEnabled ? "Blaze (pay as you go)" : "Spark (free)"}`);
});

await section("Current Firestore rules", async () => {
  const r = await api(`https://firebaserules.googleapis.com/v1/projects/${P}/releases/cloud.firestore`);
  const set = await api(`https://firebaserules.googleapis.com/v1/${r.rulesetName}`);
  console.log(`  published ${r.updateTime?.slice(0, 10)}`);
  for (const f of set.source?.files ?? []) console.log(f.content.replace(/[^\s"'@]+@[^\s"']+/g, mask));
});

console.log("\nDone. Nothing was changed. Copy everything from \"OURchat Firebase check\" down to here.");
