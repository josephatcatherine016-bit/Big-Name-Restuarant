import 'dotenv/config';
import { getApp } from './server/app.ts';

async function startServer() {
  const app = await getApp({ serveFrontend: true });
  const PORT = Number(process.env.PORT || 3000);

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BIG NAME Restaurant server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
