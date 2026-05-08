import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { analyzeTable } from '@qra/engine';
import { bridgeStore } from '../../data/live';

export async function registerSignalRoutes(app: FastifyInstance) {
  app.get('/signals/best', async (request) => {
    await bridgeStore.ensureLiveSync();
    const tableId = (request.query as any)?.tableId as string | undefined;
    return { ok: true, item: bridgeStore.getBestSignal(tableId), memory: tableId ? bridgeStore.getAiMemory(tableId) : null };
  });

  app.get('/signals/context', async (request) => {
    await bridgeStore.ensureLiveSync();
    const tableId = (request.query as any)?.tableId as string | undefined;
    const activeId = tableId || bridgeStore.getDashboardOverview().activeTable?.id;
    const results500 = activeId ? bridgeStore.getTableResults(activeId) : [];
    return { ok: true, data: { tableId: activeId ?? null, results500, recent50: results500.slice(0, 50) } };
  });

  app.post('/signals/analyze', async (request) => {
    const schema = z.object({ tableId: z.string(), provider: z.string(), results500: z.array(z.number()), recent50: z.array(z.number()), enabledStrategies: z.array(z.string()).optional(), galeCount: z.number().int().min(0).max(6).optional(), decisionMode: z.enum(['strategies','hybrid','autonomous']).optional(), aiAdaptiveMode: z.enum(['auto','conservative','balanced','aggressive']).optional() });
    const input = schema.parse(request.body);
    const items = analyzeTable({ ...input, enabledStrategies: input.enabledStrategies || ['fusion', 'fusion-compact', 'p2', 'p2-compact', 's72', 's72-compact'], galeCount: input.galeCount, decisionMode: input.decisionMode, aiAdaptiveMode: input.aiAdaptiveMode, tableMemory: bridgeStore.getAiMemory(input.tableId) });
    bridgeStore.updateAiMemoryFromSignals(input.tableId, items);
    return { ok: true, items, memory: bridgeStore.getAiMemory(input.tableId) };
  });
}
