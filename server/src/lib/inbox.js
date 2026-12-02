import { ImapFlow } from 'imapflow';
import { ingestEmail } from './email.js';

// Stage 9: reads forwarded emails from the Gmail inbox over IMAP.
// Needs IMAP_USER (the Gmail address) and IMAP_PASSWORD (a Google app
// password, not the account password). Without them, reading is skipped.
// Only the counts are logged, never addresses, subjects or text.

const MAX_PER_TICK = 25;

export const inboxConfigured = () => Boolean(process.env.IMAP_USER && process.env.IMAP_PASSWORD);

/**
 * Fetches unseen emails, saves each as a letter (lib/email.js), and marks
 * them seen so they're read once. An email that fails is left unseen.
 * @returns {{ skipped: true } | { fetched, created, duplicate, unknown, empty, failed }}
 */
export async function readInbox() {
  if (!inboxConfigured()) return { skipped: true };
  const client = new ImapFlow({
    host: process.env.IMAP_HOST || 'imap.gmail.com',
    port: 993,
    secure: true,
    auth: { user: process.env.IMAP_USER, pass: process.env.IMAP_PASSWORD },
    logger: false, // imapflow's logs would include addresses
  });
  const counts = { fetched: 0, created: 0, duplicate: 0, unknown: 0, empty: 0, failed: 0 };

  await client.connect();
  const lock = await client.getMailboxLock('INBOX');
  try {
    const uids = ((await client.search({ seen: false }, { uid: true })) || []).slice(0, MAX_PER_TICK);
    for (const uid of uids) {
      counts.fetched += 1;
      try {
        const msg = await client.fetchOne(uid, { source: true }, { uid: true });
        const result = await ingestEmail(msg.source);
        counts[result.status] += 1;
        await client.messageFlagsAdd(uid, ['\\Seen'], { uid: true });
      } catch (err) {
        counts.failed += 1;
        console.error(`Inbox: an email couldn't be read (${err?.name ?? 'Error'})`);
      }
    }
  } finally {
    lock.release();
    await client.logout().catch(() => {});
  }
  return counts;
}
