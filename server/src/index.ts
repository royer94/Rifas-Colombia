import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { getDb } from './db/connection.js';
import { runMigrations } from './db/migrate.js';
import { seedInitialAdmin } from './db/seed.js';
import { authRouter } from './routes/auth.js';
import { adminRafflesRouter } from './routes/adminRaffles.js';
import { adminUsersRouter } from './routes/adminUsers.js';
import { publicRouter } from './routes/public.js';
import { releaseExpiredNumbers } from './services/expiration.js';
import { escapeHtml, formatCop, normalizeText } from './utils/validation.js';

let initPromise: Promise<void> | null = null;
let cachedIndexHtml: string | null = null;

export function ensureDatabaseReady(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const db = getDb();
      await runMigrations(db);
      if (process.env.AUTO_SEED !== 'false') {
        await seedInitialAdmin(db);
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export function resetDatabaseInitForTesting(): void {
  initPromise = null;
}

async function loadIndexHtml(req: express.Request): Promise<string | null> {
  if (cachedIndexHtml) return cachedIndexHtml;

  const localPath = path.resolve(process.cwd(), 'dist-client', 'index.html');
  if (fs.existsSync(localPath)) {
    cachedIndexHtml = fs.readFileSync(localPath, 'utf8');
    return cachedIndexHtml;
  }

  const host = req.headers.host;
  if (host) {
    try {
      const proto = req.headers['x-forwarded-proto'] === 'http' ? 'http' : 'https';
      const resp = await fetch(`${proto}://${host}/index.html`);
      if (resp.ok) {
        const html = await resp.text();
        if (html.includes('<div id="root">')) {
          cachedIndexHtml = html;
          return cachedIndexHtml;
        }
      }
    } catch {
      // Fallback silencioso
    }
  }
  return null;
}

function injectOpenGraphMeta(html: string, tags: {
  title: string;
  description: string;
  url: string;
  imageUrl?: string;
}): string {
  const safeTitle = escapeHtml(tags.title);
  const safeDesc = escapeHtml(tags.description);
  const safeUrl = escapeHtml(tags.url);
  const metaLines = [
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Rifas Colombia" />`,
    `<meta property="og:title" content="${safeTitle}" />`,
    `<meta property="og:description" content="${safeDesc}" />`,
    `<meta property="og:url" content="${safeUrl}" />`,
    `<meta name="twitter:card" content="${tags.imageUrl ? 'summary_large_image' : 'summary'}" />`,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
  ];
  if (tags.imageUrl) {
    const safeImg = escapeHtml(tags.imageUrl);
    metaLines.push(`<meta property="og:image" content="${safeImg}" />`);
    metaLines.push(`<meta name="twitter:image" content="${safeImg}" />`);
  }

  return html
    .replace(/<title>.*?<\/title>/i, `<title>${safeTitle}</title>`)
    .replace('</head>', `    ${metaLines.join('\n    ')}\n  </head>`);
}

export function createApp(options: { serveStatic?: boolean } = {}) {
  const app = express();

  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          upgradeInsecureRequests: process.env.VERCEL === '1' ? [] : null,
        },
      },
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.get('/api/health', async (_req, res) => {
    try {
      await ensureDatabaseReady();
      const db = getDb();
      res.json({ ok: true, dialect: db.dialect, time: new Date().toISOString() });
    } catch (err) {
      console.error('Error en /api/health:', err);
      res.status(500).json({ ok: false, error: 'Base de datos no disponible.' });
    }
  });

  // Asegura migraciones y seed en entornos serverless (ej. Vercel) en el primer request
  app.use('/api', async (_req, _res, next) => {
    try {
      await ensureDatabaseReady();
      next();
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/public', publicRouter);
  app.use('/api/admin/auth', authRouter);
  app.use('/api/admin/raffles', adminRafflesRouter);
  app.use('/api/admin/users', adminUsersRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Ruta de API no encontrada.' });
  });

  // Inyecta Open Graph dinámico para enlaces compartidos por WhatsApp (/r/:slug)
  app.get('/r/:slug', async (req, res, next) => {
    try {
      const slug = normalizeText(req.params.slug, 80).toLowerCase();
      const html = await loadIndexHtml(req);
      if (!html) {
        next();
        return;
      }

      if (slug) {
        await ensureDatabaseReady();
        const db = getDb();
        const raffle = await db.queryOne<{
          name: string;
          prize_text: string;
          prize_image: string;
          ticket_price_cop: number;
          lottery_name: string;
          draw_date: string;
        }>(
          `SELECT name, prize_text, prize_image, ticket_price_cop, lottery_name, draw_date
           FROM raffles
           WHERE slug = ? AND status != 'draft'`,
          [slug]
        );

        if (raffle) {
          const proto = req.headers['x-forwarded-proto'] === 'http' ? 'http' : req.protocol || 'https';
          const host = req.headers.host || '';
          const origin = host ? `${proto}://${host}` : '';
          const pageUrl = `${origin}/r/${slug}`;
          const imageUrl = raffle.prize_image && origin
            ? `${origin}/api/public/raffles/${slug}/og-image`
            : undefined;
          const desc = `Premio: ${raffle.prize_text} · Puesto: ${formatCop(Number(raffle.ticket_price_cop))} · ${raffle.lottery_name} (${raffle.draw_date})`;

          const enriched = injectOpenGraphMeta(html, {
            title: `${raffle.name} — Rifas Colombia`,
            description: desc,
            url: pageUrl,
            imageUrl,
          });
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.send(enriched);
          return;
        }
      }

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(html);
    } catch (err) {
      next(err);
    }
  });

  if (options.serveStatic !== false) {
    const distClient = path.resolve(process.cwd(), 'dist-client');
    if (fs.existsSync(distClient)) {
      app.use(express.static(distClient));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distClient, 'index.html'));
      });
    }
  }

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      console.error('Error no controlado:', err);
      res.status(500).json({ error: 'Error interno del servidor.' });
    }
  );

  return app;
}

export async function startServer() {
  await ensureDatabaseReady();
  const db = getDb();
  await releaseExpiredNumbers(db);

  // Tarea periódica cada 60 segundos para liberar números amarillos vencidos
  const interval = setInterval(() => {
    releaseExpiredNumbers(db)
      .then((released) => {
        if (released > 0) {
          console.log(`[Expiración] Se liberaron ${released} número(s) por vencimiento.`);
        }
      })
      .catch((err) => {
        console.error('[Expiración] Error al liberar números vencidos:', err);
      });
  }, 60_000);
  interval.unref();

  const port = Number(process.env.PORT ?? 3001);
  const app = createApp();
  const server = app.listen(port, () => {
    console.log(
      `Servidor de Rifas Colombia (${db.dialect}) escuchando en http://localhost:${port}`
    );
  });

  return { app, server, interval };
}

const isMain =
  process.argv[1] &&
  (process.argv[1].endsWith('index.ts') || process.argv[1].endsWith('index.js'));

if (isMain) {
  startServer().catch((err) => {
    console.error('Error al iniciar el servidor:', err);
    process.exit(1);
  });
}
