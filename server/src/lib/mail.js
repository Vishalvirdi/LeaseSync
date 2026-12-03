// Stage 10: sends email. The only file that imports nodemailer.
//
// MAIL_MODE=smtp sends through Gmail SMTP (SMTP_USER / SMTP_PASSWORD, which
// default to IMAP_USER / IMAP_PASSWORD: the same LeaseSync Gmail and its app
// password). Anything else ("console", the default) sends nothing: the email
// is kept in memory (the last 200), which tests read through
// GET /api/test/outbox. Only the subject is logged, never the address or body.

const outbox = [];
let transport; // created on first real send

export const mailMode = () => (process.env.MAIL_MODE === 'smtp' ? 'smtp' : 'console');

async function getTransport() {
  if (!transport) {
    const user = process.env.SMTP_USER || process.env.IMAP_USER;
    const pass = process.env.SMTP_PASSWORD || process.env.IMAP_PASSWORD;
    if (!user || !pass) throw new Error('MAIL_MODE=smtp needs SMTP_USER and SMTP_PASSWORD (or IMAP_*).');
    const { default: nodemailer } = await import('nodemailer');
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user, pass },
    });
  }
  return transport;
}

/** Sends one email. Throws if it couldn't be sent (SMTP mode). */
export async function sendMail({ to, subject, text }) {
  if (mailMode() === 'console') {
    outbox.push({ to, subject, text, at: new Date().toISOString() });
    if (outbox.length > 200) outbox.shift();
    if (process.env.NODE_ENV !== 'test') console.log(`Mail (console mode, not sent): ${subject}`);
    return;
  }
  const t = await getTransport();
  const from = process.env.MAIL_FROM || `LeaseSync <${process.env.SMTP_USER || process.env.IMAP_USER}>`;
  await t.sendMail({ from, to, subject, text });
}

/** Console mode only: the emails "sent" to one address (for tests). */
export const outboxFor = (to) => outbox.filter((m) => m.to.toLowerCase() === String(to).toLowerCase());
