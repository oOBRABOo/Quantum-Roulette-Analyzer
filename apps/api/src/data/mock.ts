import type { DashboardOverview, Plan, StrategySummary, TableSummary } from '@qra/shared';

export const plans: Plan[] = [
  { id: 'plan-start', name: 'Start', price: 47, billingCycle: 'monthly' },
  { id: 'plan-pro', name: 'Pro', price: 97, billingCycle: 'monthly' },
  { id: 'plan-premium', name: 'Premium', price: 197, billingCycle: 'monthly' }
];

export const strategies: StrategySummary[] = [
  { id: 'fusion', slug: 'fusion', name: 'Fusion', enabled: true, description: 'Estratégia original por setores e vizinhos.', family: 'fusion', kind: 'original' },
  { id: 'fusion-compact', slug: 'fusion-compact', name: 'Fusion Compacta 5', enabled: true, description: 'Leitura alternativa com poucas fixas dentro da Fusion.', family: 'fusion', kind: 'alternative' },
  { id: 'p2', slug: 'p2', name: 'P2', enabled: true, description: 'Estratégia P2 original com filtro 500/50.', family: 'p2', kind: 'original' },
  { id: 'p2-compact', slug: 'p2-compact', name: 'P2 Compacta 5', enabled: true, description: 'Leitura alternativa da P2 em poucas fixas.', family: 'p2', kind: 'alternative' },
  { id: 's72', slug: 's72', name: '72', enabled: true, description: 'Estratégia 72 original com gatilhos camuflados.', family: 's72', kind: 'original' },
  { id: 's72-compact', slug: 's72-compact', name: '72 Compacta 5', enabled: true, description: 'Leitura alternativa da 72 com microcobertura.', family: 's72', kind: 'alternative' }
];

export const tables: TableSummary[] = [
  { id: 'tbl-evo-auto', provider: 'evolution', name: 'Roleta Automática', slug: 'roleta-automatica', online: true, lastSpinNumber: 17, bootstrapCount: 500 },
  { id: 'tbl-prag-gor', provider: 'pragmatic', name: 'Gates of Olympus Roulette', slug: 'gates-of-olympus', online: true, lastSpinNumber: 20, bootstrapCount: 500 },
  { id: 'tbl-betco-001', provider: 'betco', name: 'Betco Auto Roulette', slug: 'betco-auto-roulette', online: false, lastSpinNumber: null, bootstrapCount: 120 }
];

export const demoResults500 = Array.from({ length: 500 }, (_, i) => [17,22,30,7,14,32,9,18,24,5,31,3,20,8,15,27,11,16,36,2][i % 20]);
export const recent50 = demoResults500.slice(0, 50);

export const dashboardOverview: DashboardOverview = {
  activeTable: tables[0],
  bestSignal: {
    strategy: 'Fusion Compacta 5',
    score: 84,
    numbers: [17,34,6,27,13],
    summary: 'Confluência 500/50 dentro da Fusion.',
    risk: 'medium',
    sourceWindow: '500/50'
  },
  recentResults: recent50,
  totalSignalsToday: 14,
  totalTablesOnline: tables.filter(x => x.online).length
};

export const users = [{ id: 'usr-admin', name: 'Admin', email: 'admin@qra.local', passwordHash: '$2a$10$abcdefghijklmnopqrstuv', role: 'ADMIN' }];
