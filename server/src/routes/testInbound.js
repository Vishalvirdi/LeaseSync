import { Router } from 'express';
import { z } from 'zod';
import { ingestEmail } from '../lib/email.js';
import { validate } from '../lib/validate.js';

// Stage 9, TESTS ONLY: POST /api/test/inbound { eml } saves an email as if it
// had arrived in the Gmail inbox. app.js mounts this only when NODE_ENV=test.
export const testInboundRouter = Router();

const body = z.object({ eml: z.string().min(1).max(5_000_000) }).strict();

testInboundRouter.post('/inbound', validate(body), async (req, res) => {
  res.json(await ingestEmail(req.valid.body.eml));
});
