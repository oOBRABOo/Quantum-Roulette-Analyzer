import type { AdaptiveAiProfile, StrategyFamily } from '@qra/shared';

export type OperatorMode = 'compact' | 'all';
export type GaleStyle = 'flat' | 'martingale' | 'custom';
export type GaleCycleMode = 'stop_on_win' | 'complete_cycle';
export type StrategyDisplayMode = 'originals' | 'alternatives' | 'all';
export type DecisionEngineMode = 'strategies' | 'hybrid' | 'autonomous';

export type StrategySlug = 'fusion' | 'fusion-compact' | 'p2' | 'p2-compact' | 's72' | 's72-compact';

export interface OperatorSettings {
  theme: 'premium-dark' | 'midnight-blue';
  refreshSeconds: 4 | 8 | 12;
  operatorMode: OperatorMode;
  alertsEnabled: boolean;
  galeCount: number;
  galeStyle: GaleStyle;
  galeCycleMode: GaleCycleMode;
  strategyDisplayMode: StrategyDisplayMode;
  decisionEngineMode: DecisionEngineMode;
  aiAdaptiveMode: AdaptiveAiProfile;
  enabledFamilies: StrategyFamily[];
  enabledStrategies: StrategySlug[];
  antiSpamEnabled: boolean;
  entryCooldownSpins: number;
  sameStrategyLockSpins: number;
  stableCyclesRequired: number;
  minScoreToConfirm: number;
  minChecklistToConfirm: number;
}

const STORAGE_KEY = 'qra.operator.settings';

export const defaultOperatorSettings: OperatorSettings = {
  theme: 'premium-dark',
  refreshSeconds: 4,
  operatorMode: 'compact',
  alertsEnabled: true,
  galeCount: 2,
  galeStyle: 'flat',
  galeCycleMode: 'stop_on_win',
  strategyDisplayMode: 'all',
  decisionEngineMode: 'autonomous',
  aiAdaptiveMode: 'auto',
  enabledFamilies: ['fusion', 'p2', 's72', 'ai'],
  enabledStrategies: ['fusion', 'fusion-compact', 'p2', 'p2-compact', 's72', 's72-compact'],
  antiSpamEnabled: true,
  entryCooldownSpins: 3,
  sameStrategyLockSpins: 6,
  stableCyclesRequired: 2,
  minScoreToConfirm: 72,
  minChecklistToConfirm: 5
};

export function loadOperatorSettings(): OperatorSettings {
  if (typeof window === 'undefined') return defaultOperatorSettings;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultOperatorSettings;
    const parsed = JSON.parse(raw) as Partial<OperatorSettings>;
    return {
      ...defaultOperatorSettings,
      ...parsed,
      galeCount: clampGales(parsed.galeCount ?? defaultOperatorSettings.galeCount),
      refreshSeconds: normalizeRefresh(parsed.refreshSeconds),
      strategyDisplayMode: normalizeStrategyDisplayMode(parsed.strategyDisplayMode),
      decisionEngineMode: normalizeDecisionEngineMode(parsed.decisionEngineMode),
      aiAdaptiveMode: normalizeAiAdaptiveMode(parsed.aiAdaptiveMode),
      enabledFamilies: normalizeFamilies(parsed.enabledFamilies),
      enabledStrategies: normalizeStrategies(parsed.enabledStrategies),
      entryCooldownSpins: clampEntryCooldown(parsed.entryCooldownSpins ?? defaultOperatorSettings.entryCooldownSpins),
      sameStrategyLockSpins: clampSameStrategyLock(parsed.sameStrategyLockSpins ?? defaultOperatorSettings.sameStrategyLockSpins),
      stableCyclesRequired: clampStableCycles(parsed.stableCyclesRequired ?? defaultOperatorSettings.stableCyclesRequired),
      minScoreToConfirm: clampMinScore(parsed.minScoreToConfirm ?? defaultOperatorSettings.minScoreToConfirm),
      minChecklistToConfirm: clampChecklist(parsed.minChecklistToConfirm ?? defaultOperatorSettings.minChecklistToConfirm),
      antiSpamEnabled: parsed.antiSpamEnabled ?? defaultOperatorSettings.antiSpamEnabled
    };
  } catch {
    return defaultOperatorSettings;
  }
}

export function saveOperatorSettings(settings: OperatorSettings) {
  if (typeof window === 'undefined') return;
  const normalized: OperatorSettings = {
    ...settings,
    galeCount: clampGales(settings.galeCount),
    refreshSeconds: normalizeRefresh(settings.refreshSeconds),
    strategyDisplayMode: normalizeStrategyDisplayMode(settings.strategyDisplayMode),
    decisionEngineMode: normalizeDecisionEngineMode(settings.decisionEngineMode),
    aiAdaptiveMode: normalizeAiAdaptiveMode(settings.aiAdaptiveMode),
    enabledFamilies: normalizeFamilies(settings.enabledFamilies),
    enabledStrategies: normalizeStrategies(settings.enabledStrategies),
    entryCooldownSpins: clampEntryCooldown(settings.entryCooldownSpins),
    sameStrategyLockSpins: clampSameStrategyLock(settings.sameStrategyLockSpins),
    stableCyclesRequired: clampStableCycles(settings.stableCyclesRequired),
    minScoreToConfirm: clampMinScore(settings.minScoreToConfirm),
    minChecklistToConfirm: clampChecklist(settings.minChecklistToConfirm),
    antiSpamEnabled: Boolean(settings.antiSpamEnabled)
  };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  window.dispatchEvent(new CustomEvent('qra:operator-settings-updated', { detail: normalized }));
}

function clampGales(value: number) {
  const numeric = Number.isFinite(value) ? value : defaultOperatorSettings.galeCount;
  return Math.max(0, Math.min(6, Math.round(numeric)));
}

function normalizeRefresh(value: number | undefined): 4 | 8 | 12 {
  if (value === 8 || value === 12) return value;
  return 4;
}

function clampEntryCooldown(value: number) {
  const numeric = Number.isFinite(value) ? value : defaultOperatorSettings.entryCooldownSpins;
  return Math.max(1, Math.min(10, Math.round(numeric)));
}

function clampSameStrategyLock(value: number) {
  const numeric = Number.isFinite(value) ? value : defaultOperatorSettings.sameStrategyLockSpins;
  return Math.max(1, Math.min(12, Math.round(numeric)));
}

function clampStableCycles(value: number) {
  const numeric = Number.isFinite(value) ? value : defaultOperatorSettings.stableCyclesRequired;
  return Math.max(1, Math.min(5, Math.round(numeric)));
}

function clampMinScore(value: number) {
  const numeric = Number.isFinite(value) ? value : defaultOperatorSettings.minScoreToConfirm;
  return Math.max(40, Math.min(95, Math.round(numeric)));
}

function clampChecklist(value: number) {
  const numeric = Number.isFinite(value) ? value : defaultOperatorSettings.minChecklistToConfirm;
  return Math.max(2, Math.min(6, Math.round(numeric)));
}

function normalizeStrategyDisplayMode(value: string | undefined): StrategyDisplayMode {
  return value === 'originals' || value === 'alternatives' ? value : 'all';
}

function normalizeDecisionEngineMode(value: string | undefined): DecisionEngineMode {
  return value === 'strategies' || value === 'hybrid' || value === 'autonomous' ? value : 'autonomous';
}

function normalizeAiAdaptiveMode(value: string | undefined): AdaptiveAiProfile {
  return value === 'conservative' || value === 'balanced' || value === 'aggressive' || value === 'auto' ? value : 'auto';
}

function normalizeFamilies(value: unknown): StrategyFamily[] {
  const allowed: StrategyFamily[] = ['fusion', 'p2', 's72', 'ai'];
  if (!Array.isArray(value)) return defaultOperatorSettings.enabledFamilies;
  const filtered = value.filter((item): item is StrategyFamily => allowed.includes(item as StrategyFamily));
  return filtered.length ? filtered : defaultOperatorSettings.enabledFamilies;
}


function normalizeStrategies(value: unknown): StrategySlug[] {
  const allowed: StrategySlug[] = ['fusion', 'fusion-compact', 'p2', 'p2-compact', 's72', 's72-compact'];
  if (!Array.isArray(value)) return defaultOperatorSettings.enabledStrategies;
  const filtered = value.filter((item): item is StrategySlug => allowed.includes(item as StrategySlug));
  return filtered.length ? filtered : defaultOperatorSettings.enabledStrategies;
}
