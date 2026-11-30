import express from 'express';
import helmet from 'helmet';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Where the built React app lives (created by `npm run build`).
const clientDist = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../client/dist'
);

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (req, res) => {
    res.json({ ok: true });
  });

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
    console.error(err.message);
    res.status(err.status || 500).json({ error: 'Something went wrong' });
  });

  return app;
}
