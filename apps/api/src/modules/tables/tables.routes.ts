import type { FastifyInstance } from 'fastify';
import { bridgeStore } from '../../data/live';

export async function registerTableRoutes(app: FastifyInstance) {
  app.get('/tables', async () => {
    await bridgeStore.ensureLiveSync();
    return { ok: true, items: bridgeStore.getLiveTables() };
  });

  app.get('/tables/:id', async (request) => {
    await bridgeStore.ensureLiveSync();
    return { ok: true, item: bridgeStore.getLiveTables().find(t => t.id === (request.params as any).id) || null };
  });

  app.get('/tables/:id/results', async (request) => {
    await bridgeStore.ensureLiveSync();
    return { ok: true, items: bridgeStore.getTableResults((request.params as any).id) };
  });
}
