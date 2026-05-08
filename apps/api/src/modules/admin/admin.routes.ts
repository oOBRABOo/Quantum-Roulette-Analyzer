import type { FastifyInstance } from 'fastify';
import { plans, tables } from '../../data/mock';

export async function registerAdminRoutes(app: FastifyInstance) {
  app.get('/admin/overview', async () => ({ ok: true, data: { users: 12, activeSubscriptions: 9, monthlyRevenue: 873, onlineTables: tables.filter(t => t.online).length } }));
  app.get('/admin/users', async () => ({ ok: true, items: [{ id: 'usr-demo', name: 'Demo User', email: 'demo@qra.local', status: 'ACTIVE', plan: 'Pro' }] }));
  app.get('/admin/subscriptions', async () => ({ ok: true, items: [{ id: 'sub-1', user: 'Demo User', plan: plans[1].name, status: 'ACTIVE' }] }));
}
