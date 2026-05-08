import type { FastifyInstance } from 'fastify';
import { bridgeStore } from '../../data/live';

export async function registerDashboardRoutes(app: FastifyInstance) {
  app.get('/dashboard/overview', async () => {
    await bridgeStore.ensureLiveSync();
    return { ok: true, data: bridgeStore.getDashboardOverview() };
  });

  app.get('/dashboard/live', async () => {
    await bridgeStore.ensureLiveSync();
    return { ok: true, data: { overview: bridgeStore.getDashboardOverview(), snapshot: bridgeStore.getBridgeSnapshot() } };
  });
}
