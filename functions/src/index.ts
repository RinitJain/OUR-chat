import * as functions from "firebase-functions/v1";
import {initializeApp} from "firebase-admin/app";
import {getFirestore} from "firebase-admin/firestore";
import {getStorage} from "firebase-admin/storage";
import {cleanupExpired} from "./cleanup";

initializeApp();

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
    const result = await cleanupExpired(getFirestore(), Date.now(), {
      dryRun,
      deleteMedia: async (id) => {
        await getStorage().bucket().deleteFiles({prefix: `media/${id}/`});
      },
    });
    // Counts only. Never message content.
    functions.logger.info("cleanup finished", result);
    return null;
  });
