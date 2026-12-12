import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { scrapePage, validateUrl } from './lib/scraper.js';
import { summarizePage } from './lib/ai.js';
import { AppError } from './lib/errors.js';

export function createApp({ scrape = scrapePage, summarize = summarizePage } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.VERCEL) app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Content-Security-Policy': "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    });
    next();
  });
  app.use(express.json({ limit: '4kb' }));
  app.get('/api/health', (_req, res) => res.json({ status: 'ok', configured: Boolean(process.env.GROQ_API_KEY) }));
  app.post('/api/summarize', rateLimit({
    windowMs: 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'You have made several requests. Please wait a minute and try again.' },
  }), async (req, res) => {
    const url = validateUrl(req.body?.url);
    const started = Date.now();
    const page = await scrape(url.href);
    const result = await summarize(page);
    res.set('Cache-Control', 'no-store').json({ ...result, title: page.title, url: page.url, wordCount: page.wordCount, truncated: page.truncated, elapsedMs: Date.now() - started });
  });
  app.use('/api', (_req, res) => res.status(404).json({ error: 'API endpoint not found.' }));
  app.use(express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), 'public')));
  app.use((error, _req, res, _next) => {
    const status = error instanceof AppError ? error.status : error.type === 'entity.too.large' ? 413 : error.type === 'entity.parse.failed' ? 400 : 500;
    const message = error instanceof AppError ? error.message : status === 413 ? 'The request is too large.' : status === 400 ? 'Send a valid JSON request.' : 'Something went wrong. Please try again.';
    res.status(status).set('Cache-Control', 'no-store').json({ error: message });
  });
  return app;
}

const app = createApp();
export default app;
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Briefly is ready at http://localhost:${port}`));
}
