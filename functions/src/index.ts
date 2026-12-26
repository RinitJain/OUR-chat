import * as functions from "firebase-functions/v1";
import {initializeApp} from "firebase-admin/app";
import {getFirestore} from "firebase-admin/firestore";
import {getStorage} from "firebase-admin/storage";
import {cleanupExpired, findOrphans} from "./cleanup";

initializeApp();

// Named here because the function was first deployed before the project had a
// bucket, so its built-in config doesn't know about one.
const MEDIA_BUCKET = process.env.MEDIA_BUCKET ||
  "ourchat-5b2e1.firebasestorage.app";

/**
 * Same name, same schedule, same rule as the original deleteOldMessages, so
 * it deploys in place over the existing function. Still a 1st-gen scheduled
 * function on purpose: switching to 2nd gen needs a delete-then-create,
 * which would leave a gap with no cleanup.
 *
 * Set CLEANUP_DRY_RUN=true (functions/.env) to only report what would go.
 */
export const deleteOldMessages = functions
  .runWith({timeoutSeconds: 300, memory: "256MB"})
  .pubsub.schedule("every 6 hours")
  .timeZone("Asia/Kolkata")
  .onRun(async () => {
    const dryRun = process.env.CLEANUP_DRY_RUN === "true";
    const bucket = getStorage().bucket(MEDIA_BUCKET);
    const deleteMedia = async (id: string) => {
      await bucket.deleteFiles({prefix: `media/${id}/`});
    };
    const result = await cleanupExpired(getFirestore(), Date.now(), {
      dryRun,
      deleteMedia,
    });
    // Counts only. Never message content.
    functions.logger.info("cleanup finished", result);

    // Separate, so trouble with files never affects the 24-hour rule.
    try {
      const [files] = await bucket.getFiles({prefix: "media/"});
      const orphans = await findOrphans(getFirestore(), Date.now(),
        files.map((f) => ({
          path: f.name,
          createdMs: Date.parse(String(f.metadata.timeCreated)),
        })));
      if (!dryRun) for (const id of orphans) await deleteMedia(id);
      functions.logger.info("leftover files", {dryRun, count: orphans.length});
    } catch (err) {
      functions.logger.warn("leftover files not checked",
        {code: (err as {code?: unknown}).code ?? "unknown"});
    }
    return null;
  });
