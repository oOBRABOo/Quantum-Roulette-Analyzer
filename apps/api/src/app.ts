import Fastify from 'fastify';
import cors from '@fastify/cors';
import sensible from '@fastify/sensible';
import { registerAuthRoutes } from './modules/auth/auth.routes';
import { registerPlanRoutes } from './modules/plans/plans.routes';
import { registerDashboardRoutes } from './modules/dashboard/dashboard.routes';
import { registerTableRoutes } from './modules/tables/tables.routes';
import { registerStrategyRoutes } from './modules/strategies/strategies.routes';
import { registerSignalRoutes } from './modules/signals/signals.routes';
import { registerAdminRoutes } from './modules/admin/admin.routes';
import { registerBridgeRoutes } from './modules/bridge/bridge.routes';

export async function buildApp() {
  const app = Fastify({ logger: true });
  await app.register(cors, { origin: true, credentials: true });
  await app.register(sensible);

  app.get('/health', async () => ({ ok: true }));
  await registerAuthRoutes(app);
  await registerPlanRoutes(app);
  await registerDashboardRoutes(app);
  await registerTableRoutes(app);
  await registerStrategyRoutes(app);
  await registerSignalRoutes(app);
  await registerBridgeRoutes(app);
  await registerAdminRoutes(app);
  return app;
}
