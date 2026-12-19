/**
 * The 24-hour rule. Unchanged from the original function:
 *   delete a message when it is NOT starred and its timestamp is older
 *   than 24 hours.
 *
 * What's different:
 *   - message text is never logged (it used to be, which kept private text in
 *     Cloud Logging long after the 24 hours), only counts;
 *   - a dry-run mode that reports what would be deleted and deletes nothing;
 *   - media files under media/{messageId}/ are removed with their message.
 */
import type {Firestore} from "firebase-admin/firestore";

export const LIFETIME_MS = 24 * 60 * 60 * 1000;
const BATCH_LIMIT = 450;

export interface CleanupResult {
  dryRun: boolean;
  /** Messages older than 24 hours that were looked at. */
  scanned: number;
  /** Of those, starred and therefore kept. */
  keptStarred: number;
  /** Deleted (or, in dry run, would be deleted). */
  deleted: number;
  /** Message ids with media whose files were removed. */
  mediaFolders: number;
  cutoff: string;
}

export interface CleanupOptions {
  dryRun?: boolean;
  /** Called with the message id for each deleted message that had media. */
  deleteMedia?: (messageId: string) => Promise<void>;
}

/**
 * Deletes unstarred messages older than 24 hours (or only counts them in
 * dry run). Returns counts; never message content.
 * @param {Firestore} db Firestore instance.
 * @param {number} now Current time in ms.
 * @param {CleanupOptions} options Dry run and media deletion.
 * @return {Promise<CleanupResult>} What was (or would be) deleted.
 */
export async function cleanupExpired(
  db: Firestore,
  now: number,
  {dryRun = false, deleteMedia}: CleanupOptions = {},
): Promise<CleanupResult> {
  const cutoff = new Date(now - LIFETIME_MS);
  const snap = await db.collection("messages")
    .where("timestamp", "<", cutoff)
    .get();

  // star must be exactly true to keep; anything else follows the 24h rule,
  // exactly as before.
  const toDelete = snap.docs.filter((d) => d.get("star") !== true);
  const result: CleanupResult = {
    dryRun,
    scanned: snap.size,
    keptStarred: snap.size - toDelete.length,
    deleted: toDelete.length,
    mediaFolders: 0,
    cutoff: cutoff.toISOString(),
  };
  if (dryRun || toDelete.length === 0) return result;

  for (let i = 0; i < toDelete.length; i += BATCH_LIMIT) {
    const batch = db.batch();
    for (const d of toDelete.slice(i, i + BATCH_LIMIT)) {
      // Precondition: if it was starred since the query, the batch fails
      // and nothing in it is deleted; the next run tries again.
      batch.delete(d.ref, {lastUpdateTime: d.updateTime});
    }
    await batch.commit();
  }

  if (deleteMedia) {
    for (const d of toDelete) {
      if (d.get("media") != null) {
        await deleteMedia(d.id);
        result.mediaFolders++;
      }
    }
  }
  return result;
}
