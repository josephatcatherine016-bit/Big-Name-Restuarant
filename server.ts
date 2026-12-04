import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { initDatabase, publicUploadsDir } from './server/db.ts';
import { ensureEnvAdminSeeded } from './server/auth.ts';
import { publicRouter } from './server/routes/public.ts';
import { adminRouter } from './server/routes/admin.ts';

async function startServer() {
  initDatabase();
  ensureEnvAdminSeeded();

  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Serve uploaded public media (menu photos, gallery, slider images, review photos)
  app.use('/uploads', express.static(publicUploadsDir));

  // API routes
  app.use('/api', publicRouter);
  app.use('/api/admin', adminRouter);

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
