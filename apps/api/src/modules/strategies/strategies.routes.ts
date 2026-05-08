import type { FastifyInstance } from 'fastify';
import { strategies } from '../../data/mock';
export async function registerStrategyRoutes(app: FastifyInstance) {
  app.get('/strategies', async () => ({ ok: true, items: strategies }));
}
