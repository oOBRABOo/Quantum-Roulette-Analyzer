import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { bridgeStore } from '../../data/live';

const sessionSchema = z.object({
  tableId: z.string().min(1),
  provider: z.enum(['evolution', 'pragmatic', 'betco']),
  name: z.string().optional(),
  slug: z.string().optional(),
  pageUrl: z.string().optional(),
  wss: z.string().optional(),
  online: z.boolean().optional(),
  source: z.string().optional(),
  timestamp: z.string().optional()
});

const bootstrapSchema = z.object({
  tableId: z.string().min(1),
  provider: z.enum(['evolution', 'pragmatic', 'betco']),
  recentResults: z.array(z.number()),
  lastGameId: z.string().nullable().optional(),
  source: z.string().optional(),
  timestamp: z.string().optional()
});

const spinSchema = z.object({
  tableId: z.string().min(1),
  provider: z.enum(['evolution', 'pragmatic', 'betco']),
  number: z.number().int().min(0).max(36),
  gameId: z.string().nullable().optional(),
  source: z.string().optional(),
  timestamp: z.string().optional()
});

export async function registerBridgeRoutes(app: FastifyInstance) {
  app.get('/bridge/snapshot', async () => ({ ok: true, data: bridgeStore.getBridgeSnapshot() }));

  app.get('/bridge/legacy/snapshot', async () => {
    const data = await bridgeStore.getLegacyBridgeSnapshot();
    return { ok: !!data, data };
  });

  app.post('/bridge/legacy/sync', async () => {
    const result = await bridgeStore.syncLegacyBridge(true);
    return { ok: result.ok, data: result };
  });

  app.post('/bridge/session', async (request) => {
    const payload = sessionSchema.parse(request.body);
    return { ok: true, item: bridgeStore.upsertSession(payload) };
  });

  app.post('/bridge/bootstrap', async (request) => {
    const payload = bootstrapSchema.parse(request.body);
    return { ok: true, item: bridgeStore.upsertBootstrap(payload) };
  });

  app.post('/bridge/spin', async (request) => {
    const payload = spinSchema.parse(request.body);
    return { ok: true, item: bridgeStore.upsertSpin(payload) };
  });

  app.post('/bridge/reset', async () => {
    bridgeStore.resetLiveBridge();
    return { ok: true };
  });
}
