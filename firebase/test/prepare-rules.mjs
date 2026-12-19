// Copies the draft rules with fixed test uids in place of the placeholders.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const rules = readFileSync(join(here, "..", "firestore.rules"), "utf8")
  .replace("ROMEO_UID_PLACEHOLDER", "test-romeo")
  .replace("JULIET_UID_PLACEHOLDER", "test-juliet");
writeFileSync(join(here, ".generated.rules"), rules);
