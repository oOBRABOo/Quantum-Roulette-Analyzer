import type {
  BridgeBootstrapPayload,
  BridgeSessionPayload,
  BridgeSnapshot,
  BridgeSpinPayload,
  BridgeTableSnapshot,
  DashboardOverview,
  ProviderSlug,
  TableAiMemorySnapshot,
  TableSummary
} from '@qra/shared';
import { analyzeTable } from '@qra/engine';
import { dashboardOverview as fallbackOverview, demoResults500, tables as fallbackTables } from './mock';

interface SessionState {
  tableId: string;
  provider: ProviderSlug;
  name: string;
  slug: string;
  pageUrl?: string;
  wss?: string;
  source?: string;
  online: boolean;
  updatedAt: string;
}

interface BootstrapState {
  recentResults: number[];
  lastGameId?: string | null;
  updatedAt: string;
}

interface SpinState {
  number: number;
  gameId?: string | null;
  updatedAt: string;
  source?: string;
}

interface AiMemoryState extends TableAiMemorySnapshot {
  updatedAt: string;
}

interface LegacyBridgeTable {
  tableId?: string;
  meta?: {
    tableId?: string;
    provider?: string;
    pageUrl?: string;
    wss?: string;
    source?: string;
    online?: boolean;
    bootstrapCount?: number;
    lastSpinNumber?: number | null;
  } | null;
  session?: {
    tableId?: string;
    provider?: string;
    pageUrl?: string;
    wss?: string;
    source?: string;
    online?: boolean;
    lastSeenAt?: string;
  } | null;
  bootstrap?: {
    recentResults?: number[];
    lastGameId?: string | null;
    updatedAt?: string;
  } | null;
  spin?: {
    number?: number | null;
    gameId?: string | null;
    timestamp?: string;
    source?: string;
  } | null;
}

interface LegacyBridgeSnapshot {
  ok?: boolean;
  generatedAt?: string;
  lastEventId?: number;
  tables?: LegacyBridgeTable[];
}

const sessions = new Map<string, SessionState>();
const bootstraps = new Map<string, BootstrapState>();
const spins = new Map<string, SpinState>();
const aiMemory = new Map<string, AiMemoryState>();
let lastEventId = 0;

const LEGACY_BRIDGE_URL = process.env.LEGACY_BRIDGE_URL || 'http://127.0.0.1:17333';
let lastLegacySyncAt = 0;
let syncPromise: Promise<{ ok: boolean; imported: number; reason?: string }> | null = null;

function nowIso(input?: string) {
  return input || new Date().toISOString();
}

function slugify(input: string) {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'table';
}

function displayNameFromTableId(tableId: string) {
  const end = tableId.split(':').pop() || tableId;
  return end.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function sanitizeResults(numbers: number[]) {
  return numbers.filter(n => Number.isInteger(n) && n >= 0 && n <= 36).slice(0, 500);
}

function uniqueConsecutive(numbers: number[]) {
  const out: number[] = [];
  for (const n of numbers) {
    if (out[out.length - 1] !== n) out.push(n);
  }
  return out;
}

function normalizeProvider(value?: string | null, hints: string[] = []): ProviderSlug | null {
  const bag = [value || '', ...hints].join(' ').toLowerCase();
  if (bag.includes('evolution')) return 'evolution';
  if (bag.includes('pragmatic')) return 'pragmatic';
  if (bag.includes('betco') || bag.includes('betcoswarm')) return 'betco';
  return null;
}

function looksLikeRoulette(text: string) {
  const value = text.toLowerCase();
  return /(roulette|roleta|ruleta|auto-roulette|auto roulette|gatesofolympus|olympus|fortune|mega roulette|roleta automatica|roleta automática)/.test(value);
}

function isNoiseTableId(tableId: string) {
  const value = tableId.toLowerCase();
  return [
    'pragmatic:all',
    'pragmatic:@pp/lobby'
  ].includes(value) || /(highflyer|blackjack|baccarat|chat|lobby|preferences|translations|language_files|table_name\.json|core\.json|release\.json|manifest\.json|fetchpromotions|balance|settings)/.test(value);
}

function isUsableLegacyTable(entry: LegacyBridgeTable) {
  const tableId = String(entry.tableId || entry.meta?.tableId || '').trim();
  if (!tableId || isNoiseTableId(tableId)) return false;
  const provider = normalizeProvider(entry.session?.provider || entry.meta?.provider, [tableId, entry.session?.pageUrl || '', entry.meta?.pageUrl || '', entry.session?.wss || '', entry.meta?.wss || '']);
  if (!provider) return false;
  const combined = [tableId, entry.session?.pageUrl || '', entry.meta?.pageUrl || '', entry.session?.wss || '', entry.meta?.wss || ''].join(' ');
  if (!looksLikeRoulette(combined)) return false;
  const recentResults = Array.isArray(entry.bootstrap?.recentResults) ? sanitizeResults(entry.bootstrap!.recentResults as number[]) : [];
  const online = !!(entry.session?.online ?? entry.meta?.online ?? false);
  return online || recentResults.length > 0 || Number.isInteger(entry.spin?.number);
}

function upsertSession(payload: BridgeSessionPayload) {
  const updatedAt = nowIso(payload.timestamp);
  const name = payload.name || displayNameFromTableId(payload.tableId);
  const slug = payload.slug || slugify(name);
  const state: SessionState = {
    tableId: payload.tableId,
    provider: payload.provider,
    name,
    slug,
    pageUrl: payload.pageUrl,
    wss: payload.wss,
    source: payload.source,
    online: payload.online ?? true,
    updatedAt
  };
  sessions.set(payload.tableId, state);
  lastEventId += 1;
  return state;
}

function upsertBootstrap(payload: BridgeBootstrapPayload) {
  const updatedAt = nowIso(payload.timestamp);
  if (!sessions.has(payload.tableId)) {
    upsertSession({ tableId: payload.tableId, provider: payload.provider, online: true, source: payload.source, timestamp: updatedAt });
  }
  const state: BootstrapState = {
    recentResults: uniqueConsecutive(sanitizeResults(payload.recentResults)),
    lastGameId: payload.lastGameId,
    updatedAt
  };
  bootstraps.set(payload.tableId, state);
  lastEventId += 1;
  return state;
}

function upsertSpin(payload: BridgeSpinPayload) {
  const updatedAt = nowIso(payload.timestamp);
  if (!sessions.has(payload.tableId)) {
    upsertSession({ tableId: payload.tableId, provider: payload.provider, online: true, source: payload.source, timestamp: updatedAt });
  }
  const state: SpinState = {
    number: payload.number,
    gameId: payload.gameId,
    updatedAt,
    source: payload.source
  };
  spins.set(payload.tableId, state);

  const currentBootstrap = bootstraps.get(payload.tableId);
  const nextResults = currentBootstrap?.recentResults ? [...currentBootstrap.recentResults] : [];
  if (nextResults[0] !== payload.number) nextResults.unshift(payload.number);
  bootstraps.set(payload.tableId, {
    recentResults: sanitizeResults(nextResults),
    lastGameId: payload.gameId ?? currentBootstrap?.lastGameId ?? null,
    updatedAt
  });

  lastEventId += 1;
  return state;
}

function toTableSummary(session: SessionState): TableSummary {
  const bootstrap = bootstraps.get(session.tableId);
  const spin = spins.get(session.tableId);
  return {
    id: session.tableId,
    provider: session.provider,
    name: session.name,
    slug: session.slug,
    online: session.online,
    lastSpinNumber: spin?.number ?? bootstrap?.recentResults?.[0] ?? null,
    bootstrapCount: bootstrap?.recentResults?.length ?? 0
  };
}

function mapLegacyEntry(entry: LegacyBridgeTable) {
  const tableId = String(entry.tableId || entry.meta?.tableId || '').trim();
  const provider = normalizeProvider(entry.session?.provider || entry.meta?.provider, [tableId, entry.session?.pageUrl || '', entry.meta?.pageUrl || '', entry.session?.wss || '', entry.meta?.wss || '']);
  if (!tableId || !provider) return null;
  const online = !!(entry.session?.online ?? entry.meta?.online ?? false);
  const pageUrl = entry.session?.pageUrl || entry.meta?.pageUrl || '';
  const wss = entry.session?.wss || entry.meta?.wss || '';
  const name = displayNameFromTableId(tableId);
  const timestamp = entry.session?.lastSeenAt || entry.bootstrap?.updatedAt || entry.spin?.timestamp || nowIso();
  return {
    tableId,
    provider,
    name,
    slug: slugify(name),
    online,
    pageUrl,
    wss,
    source: entry.session?.source || entry.meta?.source || 'legacy-bridge-sync',
    timestamp,
    recentResults: Array.isArray(entry.bootstrap?.recentResults) ? sanitizeResults(entry.bootstrap!.recentResults as number[]) : [],
    lastGameId: entry.bootstrap?.lastGameId || entry.spin?.gameId || null,
    spinNumber: Number.isInteger(entry.spin?.number) ? Number(entry.spin!.number) : null,
    spinTimestamp: entry.spin?.timestamp || timestamp,
    spinSource: entry.spin?.source || 'legacy-bridge-sync'
  };
}

async function fetchLegacySnapshot(): Promise<LegacyBridgeSnapshot | null> {
  try {
    const res = await fetch(`${LEGACY_BRIDGE_URL}/snapshot`);
    if (!res.ok) return null;
    return await res.json() as LegacyBridgeSnapshot;
  } catch {
    return null;
  }
}

async function syncFromLegacyBridge(force = false) {
  const now = Date.now();
  if (!force && now - lastLegacySyncAt < 1500) {
    return { ok: true, imported: 0, reason: 'cooldown' };
  }
  if (syncPromise && !force) return syncPromise;

  syncPromise = (async () => {
    const snapshot = await fetchLegacySnapshot();
    lastLegacySyncAt = Date.now();
    if (!snapshot?.tables?.length) {
      return { ok: false, imported: 0, reason: 'legacy-bridge-unavailable' };
    }

    let imported = 0;
    for (const entry of snapshot.tables) {
      if (!isUsableLegacyTable(entry)) continue;
      const mapped = mapLegacyEntry(entry);
      if (!mapped) continue;
      upsertSession({
        tableId: mapped.tableId,
        provider: mapped.provider,
        name: mapped.name,
        slug: mapped.slug,
        pageUrl: mapped.pageUrl,
        wss: mapped.wss,
        online: mapped.online,
        source: mapped.source,
        timestamp: mapped.timestamp
      });
      if (mapped.recentResults.length) {
        upsertBootstrap({
          tableId: mapped.tableId,
          provider: mapped.provider,
          recentResults: mapped.recentResults,
          lastGameId: mapped.lastGameId,
          source: 'legacy-bridge-bootstrap',
          timestamp: mapped.timestamp
        });
      }
      if (mapped.spinNumber != null) {
        upsertSpin({
          tableId: mapped.tableId,
          provider: mapped.provider,
          number: mapped.spinNumber,
          gameId: mapped.lastGameId,
          source: mapped.spinSource,
          timestamp: mapped.spinTimestamp
        });
      }
      imported += 1;
    }
    return { ok: true, imported, reason: 'synced' };
  })();

  try {
    return await syncPromise;
  } finally {
    syncPromise = null;
  }
}

export async function syncLegacyBridge(force = false) {
  return syncFromLegacyBridge(force);
}

export async function getLegacyBridgeSnapshot() {
  return fetchLegacySnapshot();
}

export async function ensureLiveSync() {
  await syncFromLegacyBridge(false);
}

export function getLiveTables(): TableSummary[] {
  const items = Array.from(sessions.values()).map(toTableSummary);
  if (!items.length) return fallbackTables;
  return items.sort((a, b) => Number(b.online) - Number(a.online) || (b.bootstrapCount || 0) - (a.bootstrapCount || 0));
}

export function getTableResults(tableId: string): number[] {
  return bootstraps.get(tableId)?.recentResults || demoResults500;
}

export function getAiMemory(tableId: string): TableAiMemorySnapshot {
  const memory = aiMemory.get(tableId);
  return memory ? {
    recentCandidateSlugs: [...memory.recentCandidateSlugs],
    recentWinningNumbers: [...memory.recentWinningNumbers],
    recentDecisionWeights: [...memory.recentDecisionWeights],
    lastProfile: memory.lastProfile
  } : { recentCandidateSlugs: [], recentWinningNumbers: [], recentDecisionWeights: [], lastProfile: undefined };
}

export function updateAiMemoryFromSignals(tableId: string, items: any[]) {
  if (!items?.length) return getAiMemory(tableId);
  const winner = items[0];
  const previous = aiMemory.get(tableId) || { recentCandidateSlugs: [], recentWinningNumbers: [], recentDecisionWeights: [], updatedAt: new Date().toISOString() };
  const next: AiMemoryState = {
    recentCandidateSlugs: [winner?.slug || winner?.strategy || 'unknown', ...previous.recentCandidateSlugs].slice(0, 8),
    recentWinningNumbers: Array.from(new Set([...(winner?.numbers || []), ...previous.recentWinningNumbers])).slice(0, 12),
    recentDecisionWeights: [winner?.diagnostics?.decisionWeight || winner?.score || 0, ...previous.recentDecisionWeights].slice(0, 6),
    lastProfile: winner?.diagnostics?.adaptiveProfile || previous.lastProfile,
    updatedAt: new Date().toISOString()
  };
  aiMemory.set(tableId, next);
  return getAiMemory(tableId);
}

export function getBestSignal(tableId?: string) {
  const tables = getLiveTables();
  const active = tableId ? tables.find(t => t.id === tableId) : tables.find(t => t.online && (t.bootstrapCount || 0) > 0);
  if (!active) return fallbackOverview.bestSignal;
  const results500 = getTableResults(active.id);
  const recent50 = results500.slice(0, 50);
  const items = analyzeTable({ tableId: active.id, provider: active.provider, results500, recent50, enabledStrategies: ['fusion', 'fusion-compact', 'p2', 'p2-compact', 's72', 's72-compact'], decisionMode: 'autonomous', aiAdaptiveMode: 'auto', tableMemory: getAiMemory(active.id) });
  updateAiMemoryFromSignals(active.id, items);
  return items[0] || null;
}

export function getDashboardOverview(): DashboardOverview {
  const liveTables = getLiveTables();
  const active = liveTables.find(t => t.online && (t.bootstrapCount || 0) > 0) || liveTables.find(t => t.online) || liveTables[0] || null;
  if (!active) return fallbackOverview;
  const results500 = getTableResults(active.id);
  const recent50 = results500.slice(0, 50);
  return {
    activeTable: active,
    bestSignal: getBestSignal(active.id),
    recentResults: recent50,
    totalSignalsToday: recent50.length ? Math.max(1, Math.round(recent50.length / 5)) : fallbackOverview.totalSignalsToday,
    totalTablesOnline: liveTables.filter(t => t.online).length
  };
}

export function getBridgeSnapshot(): BridgeSnapshot {
  const tables: BridgeTableSnapshot[] = Array.from(sessions.values()).map(session => {
    const summary = toTableSummary(session);
    const bootstrap = bootstraps.get(session.tableId);
    return {
      table: summary,
      pageUrl: session.pageUrl,
      wss: session.wss,
      source: session.source,
      lastGameId: bootstrap?.lastGameId,
      recentResults: bootstrap?.recentResults || [],
      updatedAt: bootstrap?.updatedAt || session.updatedAt
    };
  });
  return {
    generatedAt: new Date().toISOString(),
    lastEventId,
    tables: tables.sort((a, b) => Number(b.table.online) - Number(a.table.online) || b.recentResults.length - a.recentResults.length)
  };
}

export function resetLiveBridge() {
  sessions.clear();
  bootstraps.clear();
  spins.clear();
  aiMemory.clear();
  lastEventId = 0;
}

export const bridgeStore = {
  upsertSession,
  upsertBootstrap,
  upsertSpin,
  getLiveTables,
  getTableResults,
  getBestSignal,
  getDashboardOverview,
  getBridgeSnapshot,
  getAiMemory,
  updateAiMemoryFromSignals,
  resetLiveBridge,
  syncLegacyBridge,
  getLegacyBridgeSnapshot,
  ensureLiveSync
};
