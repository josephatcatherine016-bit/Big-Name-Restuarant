import 'dotenv/config';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { getApp } from '../server/app.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const app = await getApp({ serveFrontend: false });
  await new Promise<void>((resolve) => {
    res.once('finish', resolve);
    res.once('close', resolve);
    app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
  });
}
