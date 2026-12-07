import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { ensureSupabaseBuckets, isSupabaseConfigured } from './supabase.ts';
import { checkSupabaseSchemaReady, ensureSupabaseInitialDataSeeded } from './supabase-seed.ts';

export interface AppOptions {
  serveFrontend?: boolean;
}

const appPromises = new Map<string, Promise<Express>>();

export function getApp(options: AppOptions = {}): Promise<Express> {
  const serveFrontend = options.serveFrontend !== false;
  const key = serveFrontend ? 'full' : 'api';
  const existing = appPromises.get(key);
  if (existing) return existing;

  const created = buildApp(serveFrontend).catch((err) => {
    appPromises.delete(key);
    throw err;
  });
  appPromises.set(key, created);
  return created;
}

async function buildApp(serveFrontend: boolean): Promise<Express> {
  const supabaseConfigured = isSupabaseConfigured();
  let useSupabase = false;
  let supabaseSchemaReason: string | null = null;

  if (supabaseConfigured) {
    const schemaCheck = await checkSupabaseSchemaReady();
    if (schemaCheck.ready) {
      try {
        await ensureSupabaseBuckets();
        await ensureSupabaseInitialDataSeeded();
        const { ensureSupabaseEnvAdminSeeded } = await import('./routes/admin-supabase.ts');
        await ensureSupabaseEnvAdminSeeded();
        useSupabase = true;
      } catch (err) {
        supabaseSchemaReason = err instanceof Error ? err.message : String(err);
        console.warn('Supabase initialization warning, falling back to local database:', supabaseSchemaReason);
      }
    } else {
      supabaseSchemaReason = schemaCheck.reason || 'Supabase tables not created yet';
      console.warn(
        `Supabase credentials detected, but schema is not ready (${supabaseSchemaReason}). Run supabase/schema.sql in Supabase SQL Editor. Falling back to local database.`
      );
    }
  }

  const app = express();
  app.locals.supabaseConfigured = supabaseConfigured;
  app.locals.supabaseSchemaReady = useSupabase;
  app.locals.supabaseSchemaReason = supabaseSchemaReason;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '12mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Serve any committed public uploads cleanly in both local & serverless deployments
  const repoPublicUploadsDir = path.resolve(process.cwd(), 'storage', 'public-uploads');
  if (fs.existsSync(repoPublicUploadsDir)) {
    app.use('/uploads', express.static(repoPublicUploadsDir));
  }

  // Prevent stale caching on public and admin API responses
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  if (useSupabase) {
    const [{ publicSupabaseRouter }, { adminSupabaseRouter }] = await Promise.all([
      import('./routes/public-supabase.ts'),
      import('./routes/admin-supabase.ts'),
    ]);
    app.use('/api', publicSupabaseRouter);
    app.use('/api/admin', adminSupabaseRouter);
  } else {
    try {
      const [{ initDatabase, publicUploadsDir }, { ensureEnvAdminSeeded }, { publicRouter }, { adminRouter }] =
        await Promise.all([
          import('./db.ts'),
          import('./auth.ts'),
          import('./routes/public.ts'),
          import('./routes/admin.ts'),
        ]);
      initDatabase();
      ensureEnvAdminSeeded();
      if (publicUploadsDir !== repoPublicUploadsDir && fs.existsSync(publicUploadsDir)) {
        app.use('/uploads', express.static(publicUploadsDir));
      }
      app.use('/api', publicRouter);
      app.use('/api/admin', adminRouter);
    } catch (localDbErr) {
      console.error('Local SQLite fallback unavailable:', localDbErr);
      app.use('/api', (_req, res) => {
        res.status(503).json({
          error:
            'Database is not configured for this environment. Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in Vercel Environment Variables and run supabase/schema.sql.',
        });
      });
    }
  }

  if (serveFrontend) {
    const publicDir = path.resolve(process.cwd(), 'public');
    const srcAssetsDir = path.resolve(process.cwd(), 'src/assets');
    if (fs.existsSync(publicDir)) {
      app.use(express.static(publicDir));
    }
    if (fs.existsSync(srcAssetsDir)) {
      app.use('/src/assets', express.static(srcAssetsDir));
    }

    if (process.env.NODE_ENV !== 'production') {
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
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled server error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return app;
}
