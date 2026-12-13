import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import { authRouter } from './src/server/routes/auth.ts';
import { accountRouter } from './src/server/routes/account.ts';
import { buyerRouter } from './src/server/routes/buyer.ts';
import { producerRouter } from './src/server/routes/producer.ts';
import { createRateLimiter } from './src/server/security.ts';
import { processSignedPseWebhook } from './src/server/services/pse.ts';
import { LOCAL_UPLOADS_DIR } from './src/server/services/storage.ts';

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });

  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));

  // Serve locally stored validated uploads safely (when S3/R2 env is not yet configured)
  app.use('/uploads', (req, res, next) => {
    const requestedPath = req.path.replace(/^\/+/, '');
    const resolved = path.resolve(LOCAL_UPLOADS_DIR, requestedPath);
    if (!resolved.startsWith(LOCAL_UPLOADS_DIR + path.sep)) {
      res.status(403).end();
      return;
    }
    if (!fs.existsSync(resolved)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(resolved, (err) => {
      if (err) next();
    });
  });

  // REST API routes
  app.use('/api/auth', authRouter);
  app.use('/api/account', accountRouter);
  app.use('/api/buyer', buyerRouter);
  app.use('/api/producer', producerRouter);

  // Signed PSE Webhook endpoint (no user JWT — authenticated via cryptographic signature)
  const webhookRateLimit = createRateLimiter({ windowMs: 60 * 1000, max: 120, prefix: 'pse-webhook' });
  app.post('/api/webhooks/pse', webhookRateLimit, async (req, res) => {
    try {
      const result = await processSignedPseWebhook(
        (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>,
      );
      res.status(result.status).json(result.body);
    } catch (error) {
      console.error('PSE webhook handler error:', error);
      res.status(500).json({ error: 'Error procesando evento PSE.' });
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint no encontrado.' });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Surco Directo server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Surco Directo server:', err);
  process.exit(1);
});
