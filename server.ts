import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { initDatabase, publicUploadsDir } from './server/db.ts';
import { ensureEnvAdminSeeded } from './server/auth.ts';
import { publicRouter } from './server/routes/public.ts';
import { adminRouter } from './server/routes/admin.ts';
import { ensureSupabaseBuckets, isSupabaseConfigured } from './server/supabase.ts';
import { checkSupabaseSchemaReady, ensureSupabaseInitialDataSeeded } from './server/supabase-seed.ts';
import { publicSupabaseRouter } from './server/routes/public-supabase.ts';
import { adminSupabaseRouter, ensureSupabaseEnvAdminSeeded } from './server/routes/admin-supabase.ts';

async function startServer() {
  const supabaseConfigured = isSupabaseConfigured();
  let useSupabase = false;
  let supabaseSchemaReason: string | null = null;

  if (supabaseConfigured) {
    const schemaCheck = await checkSupabaseSchemaReady();
    if (schemaCheck.ready) {
      try {
        await ensureSupabaseBuckets();
        await ensureSupabaseInitialDataSeeded();
        await ensureSupabaseEnvAdminSeeded();
        useSupabase = true;
      } catch (err) {
        supabaseSchemaReason = err instanceof Error ? err.message : String(err);
        console.warn('Supabase initialization warning, keeping local database active:', supabaseSchemaReason);
      }
    } else {
      supabaseSchemaReason = schemaCheck.reason || 'Supabase tables not created yet';
      console.warn(
        `Supabase credentials detected, but schema is not ready (${supabaseSchemaReason}). Run supabase/schema.sql in Supabase SQL Editor. Keeping local database active so slides, menu, and admin login continue working.`
      );
    }
  }

  if (!useSupabase) {
    initDatabase();
    ensureEnvAdminSeeded();
  }

  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.locals.supabaseConfigured = supabaseConfigured;
  app.locals.supabaseSchemaReady = useSupabase;
  app.locals.supabaseSchemaReason = supabaseSchemaReason;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '12mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Always serve uploaded public media reliably
  app.use('/uploads', express.static(publicUploadsDir));

  // Prevent stale caching on public and admin API responses
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  // API routes
  if (useSupabase) {
    app.use('/api', publicSupabaseRouter);
    app.use('/api/admin', adminSupabaseRouter);
  } else {
    app.use('/api', publicRouter);
    app.use('/api/admin', adminRouter);
  }

  // Serve generated images & public assets reliably in both dev and production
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BIG NAME Restaurant server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
