import express from 'express';
import helmet from 'helmet';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { sameOriginJsonOnly } from './middleware/security.js';
import { authRouter } from './routes/auth.js';
import { tenanciesRouter } from './routes/tenancies.js';
import { dashboardRouter } from './routes/dashboard.js';
import { calendarRouter } from './routes/calendar.js';
import { checksRouter } from './routes/checks.js';
import { documentsRouter } from './routes/documents.js';
import { termsRouter } from './routes/terms.js';
import { askRouter } from './routes/ask.js';
import { inboxRouter } from './routes/inbox.js';
import { cronRouter } from './routes/cron.js';
import { testInboundRouter } from './routes/testInbound.js';
import { icsRouter } from './routes/ics.js';
import { settingsRouter } from './routes/settings.js';
import { householdRouter, invitesRouter } from './routes/household.js';
import { accountRouter } from './routes/account.js';

const isProduction = process.env.NODE_ENV === 'production';
const PgStore = connectPgSimple(session);

// Where the built React app lives (created by `npm run build`).
const clientDist = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../client/dist'
);

export function createApp() {
  if (!process.env.SESSION_SECRET) {
    throw new Error('SESSION_SECRET is not set (see .env.example)');
  }

  const app = express();

  app.disable('x-powered-by');
  // On Render the app sits behind one proxy; this makes req.ip, req.protocol
  // and secure cookies work correctly there.
  if (isProduction) app.set('trust proxy', 1);
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (req, res) => {
    res.json({ ok: true });
  });

  // Private calendar feed for Google/Apple Calendar. Outside /api because
  // calendar apps can't log in or send an Origin header; the secret token in
  // the URL is the key (see routes/ics.js).
  app.use('/ics', icsRouter);

  // The hourly tick (Stage 9): called by GitHub Actions with a secret header,
  // so it comes before the browser-only Origin check and sessions.
  app.use('/api/cron', cronRouter);

  app.use('/api', sameOriginJsonOnly);
  app.use(
    '/api',
    session({
      name: 'sid',
      secret: process.env.SESSION_SECRET,
      store: new PgStore({
        conString: process.env.DATABASE_URL,
        tableName: 'session', // created by the Prisma migration
      }),
      resave: false,
      saveUninitialized: false, // no cookie until someone logs in
      cookie: {
        httpOnly: true, // JavaScript in the page can't read it
        sameSite: 'lax',
        secure: isProduction, // HTTPS only on the live site
        maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
      },
    })
  );

  app.use('/api/auth', authRouter);
  app.use('/api/tenancies', tenanciesRouter);
  app.use('/api/tenancies/:tenancyId/documents/:documentId', termsRouter);
  app.use('/api/tenancies/:tenancyId/documents', documentsRouter);
  app.use('/api/tenancies/:tenancyId/ask', askRouter);
  app.use('/api/tenancies/:tenancyId/inbox', inboxRouter);
  app.use('/api/tenancies/:tenancyId', checksRouter);
  app.use('/api/tenancies/:tenancyId', calendarRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/household', householdRouter);
  app.use('/api/invites', invitesRouter);
  app.use('/api/account', accountRouter);
  // Tests only: pretend an email arrived (Stage 9). Never in production.
  if (process.env.NODE_ENV === 'test') app.use('/api/test', testInboundRouter);

  // Unknown /api routes get a JSON 404, never the React page.
  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // In production the server also serves the React app.
  if (existsSync(clientDist)) {
    app.use(express.static(clientDist));
    // Any other GET returns index.html so React can handle the route.
    app.get(/.*/, (req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // Last stop for errors: log on the server, never send a stack trace.
  app.use((err, req, res, next) => {
    // Log the error type only: messages can contain user data.
    console.error(`${req.method} ${req.path} failed: ${err.name}`);
    const status = err.status || 500;
    res.status(status).json({ error: status === 400 ? 'Bad request' : 'Something went wrong' });
  });

  return app;
}
