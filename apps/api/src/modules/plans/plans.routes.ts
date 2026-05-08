import type { FastifyInstance } from 'fastify';
import { plans } from '../../data/mock';
export async function registerPlanRoutes(app: FastifyInstance) {
  app.get('/plans', async () => ({ ok: true, items: plans }));
}
