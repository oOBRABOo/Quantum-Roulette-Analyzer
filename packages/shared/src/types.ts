export type ProviderSlug = 'evolution' | 'pragmatic' | 'betco';
export type RiskLevel = 'low' | 'medium' | 'high';
export type StrategyFamily = 'fusion' | 'p2' | 's72' | 'ai';
export type StrategyKind = 'original' | 'alternative' | 'autonomous';
export type AdaptiveAiProfile = 'auto' | 'conservative' | 'balanced' | 'aggressive';

export interface Plan {
  id: string;
  name: string;
  price: number;
  billingCycle: 'monthly' | 'quarterly' | 'yearly' | 'lifetime';
}

export interface TableSummary {
  id: string;
  provider: ProviderSlug;
  name: string;
  slug: string;
  online: boolean;
  lastSpinNumber?: number | null;
  bootstrapCount?: number;
}

export interface StrategySummary {
  id: string;
  name: string;
  slug: string;
  enabled: boolean;
  description: string;
  family?: StrategyFamily;
  kind?: StrategyKind;
  performance?: SignalPerformance;
  diagnostics?: CandidateDiagnostics;
}

export interface SignalPerformance {
  wins: number;
  losses: number;
  winRate: number;
  victoryIndex: number;
  defeatIndex: number;
  sampleSize: number;
  galeCount: number;
}

export interface CandidateDiagnostics {
  structuralSupport: number;
  recentPressure: number;
  clusterStrength: number;
  delayIndex: number;
  independenceIndex: number;
  decisionWeight: number;
  repetitionPenalty?: number;
  memoryPenalty?: number;
  stabilityIndex?: number;
  adaptiveProfile?: Exclude<AdaptiveAiProfile, 'auto'>;
  whyNow: string[];
}

export interface TableAiMemorySnapshot {
  recentCandidateSlugs: string[];
  recentWinningNumbers: number[];
  recentDecisionWeights: number[];
  lastProfile?: Exclude<AdaptiveAiProfile, 'auto'>;
}

export interface SuggestedSignal {
  strategy: string;
  slug?: string;
  score: number;
  numbers: number[];
  summary: string;
  risk: RiskLevel;
  sourceWindow: '500/50';
  family?: StrategyFamily;
  kind?: StrategyKind;
  performance?: SignalPerformance;
  diagnostics?: CandidateDiagnostics;
}

export interface DashboardOverview {
  activeTable: TableSummary | null;
  bestSignal: SuggestedSignal | null;
  recentResults: number[];
  totalSignalsToday: number;
  totalTablesOnline: number;
}

export interface BridgeSessionPayload {
  tableId: string;
  provider: ProviderSlug;
  name?: string;
  slug?: string;
  pageUrl?: string;
  wss?: string;
  online?: boolean;
  source?: string;
  timestamp?: string;
}

export interface BridgeBootstrapPayload {
  tableId: string;
  provider: ProviderSlug;
  recentResults: number[];
  lastGameId?: string | null;
  source?: string;
  timestamp?: string;
}

export interface BridgeSpinPayload {
  tableId: string;
  provider: ProviderSlug;
  number: number;
  gameId?: string | null;
  source?: string;
  timestamp?: string;
}

export interface BridgeTableSnapshot {
  table: TableSummary;
  pageUrl?: string;
  wss?: string;
  source?: string;
  lastGameId?: string | null;
  recentResults: number[];
  updatedAt: string;
}

export interface BridgeSnapshot {
  generatedAt: string;
  lastEventId: number;
  tables: BridgeTableSnapshot[];
}
