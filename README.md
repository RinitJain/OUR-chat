# OURchat

A private chat for two. Every message disappears 24 hours after it's sent, unless one of you stars it, and then it's kept forever.

**Stack:** Vite · React 19 · TypeScript · Tailwind CSS 4 · Firebase (Auth, Firestore, Cloud Functions) · Vercel.

## What's in v2

- **Login:** the Romeo & Juliet night-sky page, with a show/hide password toggle and a password reset by email. The fields carry the right `autocomplete` hints, so Chrome and other password managers save and suggest passwords properly.
- **Chat:** gradient bubbles, replies (tap a quote to jump to the original), day separators, and a timer under every unstarred message. Tap the hourglass, or double-tap the message, to keep it. Messages from the other person arrive live.
- **Memories:** everything starred, grouped by month, with a note on each and a "Disappearing soon" row with one-tap Keep.
- **Settings:** six themes (Midnight, Classic, Love, Fight, Sorry, Sunset), a password change, a plain list of how OURchat keeps things, and log out.

### The rules it keeps

| Promise | How |
|---|---|
| 24h auto-delete | Unchanged. Only the server cleanup deletes: every 6 hours it removes messages that aren't starred and are older than 24 hours. The app never deletes anything. |
| Star to keep | `star: true` is never deleted. Unstarring a message older than 24 hours always asks first. |
| Zero message loss | The app writes to the same `messages` collection in the same shape the old app reads (`sender`, `text`, `replyTo`, `timestamp`, `star`). New fields are only added alongside. It reads both old message shapes. Unsent messages are queued on the device and sent when you're back online, and each message has a client-chosen id, so a retry can't send it twice. Log out won't wipe a device that still has unsent messages. |

### Password security (the Chrome "password leaked" warning)

That warning comes from Google Password Checkup: the password **saved in Chrome** has appeared in a data breach somewhere, or is weak or reused. OURchat never stores passwords; Firebase keeps only a hash. The fix is a new, unique password, which **Settings → Password** now makes easy:

- at least 12 characters, not containing your name or email, no common passwords or keyboard runs;
- a **Suggest a strong password** button (a 20-character random password);
- a check against known breaches (Have I Been Pwned, k-anonymity: only the first 5 characters of a SHA-1 hash leave the device);
- it asks for the current password again before changing anything.

## Develop

```bash
npm install
cp .env.example .env.local      # fill in the Firebase web config
npm run dev
```

The Vercel project already has the Firebase config as `REACT_APP_FIREBASE_*`. Vite accepts that prefix, so no Vercel setting has to change.

## Test

```bash
npm test             # unit tests: message model, 24h rule, password rules, breach check
npm run test:firebase  # emulator: security rules + cleanup function   (needs Java 25)
npm run test:e2e       # emulator: the real app in Chromium, end to end (needs Java 25 + Playwright)
```

The emulator tests never touch production; they refuse to run without `FIRESTORE_EMULATOR_HOST`.
The end-to-end run signs in, checks both old message shapes, sends, replies, stars, sends while offline, then checks the message arrives exactly once. It also adds a memory note, changes the password, signs in again with it, and confirms the app deleted nothing.

## Deploy

- **Front end (Vercel):** `vercel.json` sets the Vite build, SPA routing, and security headers (CSP, HSTS, `X-Frame-Options: DENY`, a tight Permissions-Policy, `noindex`), with long caching for hashed assets. Every branch gets a preview; production only changes when `main` changes.
- **Cleanup function (`functions/`):** moved to **Node 22** (Node 18 was decommissioned by Google), with the same name, schedule and rule, so it deploys in place. It no longer logs message text, only counts. It has a dry-run mode (`CLEANUP_DRY_RUN=true`) and deletes a message's media folder along with the message.
- **Security rules (`firebase/firestore.rules`):** a **draft** that lets only your two accounts read or write. It accepts the old app's writes, allows only `star` and `caption` to change, and refuses every delete from an app. It's deliberately **not** wired into `firebase.json`.

### Needs Rinit's yes before production (nothing here has been done)

1. Back up the messages (plan phase 1).
2. Deploy the cleanup function: dry run first, then for real (`firebase deploy --only functions`).
3. Put your two real user IDs into `firebase/firestore.rules`, run `npm run test:firebase`, then publish the rules.
4. In the Firebase console, turn on **email enumeration protection** and turn off **public sign-ups** for email/password.
5. Merge to `main` to make v2 the production site.

## Photos, videos, documents and snaps

- Files live in Firebase Storage under `media/{messageId}/`, readable only by the two accounts (`firebase/storage.rules`). Download links contain a secret token, so don't share them.
- Photos are shrunk to 1600 px on the device, which also strips location data. Videos: 60 seconds, 50 MB. Documents: 50 MB.
- Unsent media waits in IndexedDB (`src/media/outbox.ts`) and resumes on the next visit.
- A snap is view-once in the app. The file itself stays until the 24-hour cleanup, and screenshots can't be blocked. Saving a snap stars it, which keeps it in Memories.
- One-time setup of the live project: `node ops/firebase-media.mjs` in Google Cloud Shell. Then deploy the cleanup function, which also removes files.
