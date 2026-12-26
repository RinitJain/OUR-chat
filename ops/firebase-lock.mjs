// Applies the planned Firebase settings for the two existing accounts.
//   1. publishes firebase/firestore.rules with the two real user ids
//   2. turns off public sign-ups
// It never reads, changes or deletes a message, an account or a password.
// Nothing happens until you type YES. Run in Google Cloud Shell:
//   node firebase-lock.mjs            apply
//   node firebase-lock.mjs --undo F   put back the rules saved in file F
const RULES_URL = "https://raw.githubusercontent.com/RinitJain/OUR-chat/24e440b5f830779b066257c5c438a2e96fe09d31/firebase/firestore.rules";
const RULES_SHA256 = "9b27b4ee6af9ee59c6a507f53ba11544cac10eec1c3c3901ae4fcca0bb355e6e";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";

const P = "ourchat-5b2e1";
const RULES_API = "https://firebaserules.googleapis.com/v1";
const RELEASE = `projects/${P}/releases/cloud.firestore`;
const CONFIG = `https://identitytoolkit.googleapis.com/admin/v2/projects/${P}/config`;
const token = execFileSync("gcloud", ["auth", "print-access-token"], { encoding: "utf8" }).trim();

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, "x-goog-user-project": P, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status} ${json.error?.message?.slice(0, 300) ?? ""}`);
  return json;
}
const mask = (e = "") => e.replace(/^(.).*(@.*)$/, "$1***$2");
const liveRules = async () => {
  const release = await api("GET", `${RULES_API}/${RELEASE}`);
  return (await api("GET", `${RULES_API}/${release.rulesetName}`)).source.files[0].content;
};
async function publish(content) {
  // Google compiles the rules here and refuses them if they are invalid.
  const set = await api("POST", `${RULES_API}/projects/${P}/rulesets`, {
    source: { files: [{ name: "firestore.rules", content }] },
  });
  await api("PATCH", `${RULES_API}/${RELEASE}`, { release: { name: RELEASE, rulesetName: set.name } });
  if ((await liveRules()) !== content) throw new Error("the live rules are not the ones just published");
}
async function confirm(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${question}\nType YES to go ahead: `);
  rl.close();
  if (answer.trim() !== "YES") { console.log("Stopped. Nothing was changed."); process.exit(0); }
}

async function main() {
  console.log("OURchat Firebase lock-down");

  if (process.argv[2] === "--undo") {
    const old = readFileSync(process.argv[3], "utf8");
    await confirm("This puts back the old rules from that file.");
    await publish(old);
    console.log("  old rules are back. Sign-ups were not touched.");
    return;
  }

  const res = await fetch(RULES_URL);
  const draft = await res.text();
  if (!res.ok || createHash("sha256").update(draft).digest("hex") !== RULES_SHA256) throw new Error("could not get the expected rules file");

  const users = (await api("POST", `https://identitytoolkit.googleapis.com/v1/projects/${P}/accounts:query`, { returnUserInfo: true })).userInfo ?? [];
  if (users.length !== 2 || users.some((u) => !/^[A-Za-z0-9_-]{6,128}$/.test(u.localId ?? ""))) {
    throw new Error(`expected exactly 2 accounts, found ${users.length}`);
  }
  // Both ids go in one list and have equal rights, so their order is irrelevant.
  const rules = draft.replace("'ROMEO_UID_PLACEHOLDER'", `'${users[0].localId}'`).replace("'JULIET_UID_PLACEHOLDER'", `'${users[1].localId}'`);
  if (rules.includes("PLACEHOLDER")) throw new Error("the user ids were not filled in");

  const saved = join(homedir(), `ourchat-old-rules-${new Date().toISOString().replace(/[:.]/g, "-")}.txt`);
  writeFileSync(saved, await liveRules(), { mode: 0o600, flag: "wx" });
  console.log(`  current rules saved: ${saved}`);

  await confirm(`\nThis will:\n  - let only ${users.map((u) => mask(u.email)).join(" and ")} read or send messages\n  - stop anyone deleting messages from an app (the 24h cleanup still can)\n  - turn off new sign-ups`);

  await publish(rules);
  console.log("  DONE  new rules are live");

  await api("PATCH", `${CONFIG}?updateMask=client.permissions.disabledUserSignup`, { client: { permissions: { disabledUserSignup: true } } });
  if (!(await api("GET", CONFIG)).client?.permissions?.disabledUserSignup) throw new Error("sign-ups still look open");
  console.log("  DONE  new sign-ups are off");

  // Read-only: did the cleanup really run? Asks only for the status lines,
  // never the lines that contain message text.
  try {
    const log = await api("POST", "https://logging.googleapis.com/v2/entries:list", {
      resourceNames: [`projects/${P}`],
      filter: `resource.type="cloud_function" AND resource.labels.function_name="deleteOldMessages" AND textPayload:"Function execution took" AND timestamp>="${new Date(Date.now() - 7 * 86400_000).toISOString()}"`,
      orderBy: "timestamp desc",
      pageSize: 4,
    });
    const rows = (log.entries ?? []).filter((e) => e.textPayload?.startsWith("Function execution took"));
    console.log(`\n  cleanup runs in the last 7 days (latest ${rows.length}):`);
    for (const e of rows) console.log(`    ${e.timestamp}  ${e.textPayload}`);
  } catch (e) { console.log(`\n  could not read cleanup logs: ${e.message}`); }

  console.log(`\nFinished. Copy everything from "OURchat Firebase lock-down" down to here.\nTo undo the rules: node firebase-lock.mjs --undo ${saved}`);
}
main().catch((e) => {
  console.log(`\nSTOPPED: ${e.message}\nLines marked DONE above took effect; nothing after them did. Paste this to Claude.`);
  process.exitCode = 1;
});
