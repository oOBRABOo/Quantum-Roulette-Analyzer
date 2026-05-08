import { AdaptiveAiProfile, clamp, EURO_WHEEL, SuggestedSignal, TableAiMemorySnapshot } from '@qra/shared';

export type DecisionMode = 'strategies' | 'hybrid' | 'autonomous';

export interface AnalyzeTableInput {
  tableId: string;
  provider: string;
  results500: number[];
  recent50: number[];
  enabledStrategies: string[];
  galeCount?: number;
  decisionMode?: DecisionMode;
  aiAdaptiveMode?: AdaptiveAiProfile;
  tableMemory?: TableAiMemorySnapshot;
}

type SignalBuilder = (sample500: number[], recent50: number[]) => SuggestedSignal;

const fusionCoverage = [17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 28, 12, 35, 3, 26];
const evenCoverage = Array.from({ length: 18 }, (_, i) => (i + 1) * 2);
const s72Triggers = new Set([2, 7, 12, 17, 22, 27, 32, 11, 16, 25, 34]);
const wheel5 = buildWheelWindows(5);
const wheel7 = buildWheelWindows(7);
const defaultStrategyOrder = ['fusion', 'fusion-compact', 'p2', 'p2-compact', 's72', 's72-compact'];
const defaultAutonomousOrder = ['ai-hot-sector-5', 'ai-rebound-5', 'ai-wheel-cluster-7', 'ai-last-flow-neighbors', 'ai-delay-balance-5', 'ai-sector-balance-7'];

function countOccurrences(value: number, sample: number[]) {
  return sample.filter(x => x === value).length;
}

function countHits(numbers: number[], sample: number[]) {
  const set = new Set(numbers);
  return sample.reduce((acc, n) => acc + (set.has(n) ? 1 : 0), 0);
}

function lastSeenDistance(value: number, sample: number[]) {
  const index = sample.indexOf(value);
  return index === -1 ? sample.length : index;
}

function sanitize(numbers: number[]) {
  return numbers.filter(n => Number.isInteger(n) && n >= 0 && n <= 36);
}

function average(values: number[]) {
  return values.length ? values.reduce((acc, value) => acc + value, 0) / values.length : 0;
}

function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

function buildWheelWindows(size: number) {
  return EURO_WHEEL.map((_, start) => {
    const numbers = Array.from({ length: size }, (_, offset) => EURO_WHEEL[(start + offset) % EURO_WHEEL.length]);
    return Array.from(new Set(numbers));
  });
}

function scoreWheelWindow(numbers: number[], sample500: number[], recent50: number[]) {
  const baseHits = countHits(numbers, sample500);
  const recentHits = countHits(numbers, recent50);
  const expected = (baseHits / Math.max(sample500.length, 1)) * Math.max(recent50.length, 1);
  const pressure = recentHits - expected;
  const lastTouch = average(numbers.map(number => lastSeenDistance(number, recent50)));
  const freshnessBonus = clamp(lastTouch, 0, 18);
  const structuralGap = baseHits - recentHits;
  return {
    baseHits,
    recentHits,
    expected,
    pressure,
    freshnessBonus,
    structuralGap,
    total: pressure * 6 + recentHits * 2 + freshnessBonus * 0.7
  };
}

function buildCoverageSignal(params: {
  strategy: string;
  slug: string;
  family?: SuggestedSignal['family'];
  kind: SuggestedSignal['kind'];
  numbers: number[];
  score: number;
  summary: string;
  risk: SuggestedSignal['risk'];
}): SuggestedSignal {
  return {
    strategy: params.strategy,
    slug: params.slug,
    family: params.family,
    kind: params.kind,
    numbers: Array.from(new Set(params.numbers)).slice(0, 24),
    score: clamp(Math.round(params.score), 1, 99),
    summary: params.summary,
    risk: params.risk,
    sourceWindow: '500/50'
  };
}

function rankByPressure(numbers: number[], sample500: number[], recent50: number[], mode: 'under' | 'over') {
  return numbers
    .map(n => {
      const base = countOccurrences(n, sample500);
      const recent = countOccurrences(n, recent50);
      const lastDistance = lastSeenDistance(n, recent50);
      const score = mode === 'under'
        ? base * 1.4 - recent * 2.1 + lastDistance * 0.45
        : recent * 2.3 + base * 0.7 - lastDistance * 0.2;
      return { n, score };
    })
    .sort((a, b) => b.score - a.score);
}

function normalizeSignal(signal: SuggestedSignal) {
  return {
    ...signal,
    numbers: Array.from(new Set(signal.numbers)).filter(n => Number.isInteger(n) && n >= 0 && n <= 36).slice(0, 24),
    score: clamp(Math.round(signal.score), 1, 99)
  } satisfies SuggestedSignal;
}

function diagnoseSignal(signal: SuggestedSignal, sample500: number[], recent50: number[], mode: DecisionMode) {
  const numbers = signal.numbers || [];
  const structuralSupport = clamp(Math.round((countHits(numbers, sample500) / Math.max(sample500.length, 1)) * 100 * 5), 0, 100);
  const recentPressure = clamp(Math.round((countHits(numbers, recent50) / Math.max(recent50.length, 1)) * 100 * 8), 0, 100);
  const clusterStrength = clamp(Math.round(average(numbers.map(number => 20 - Math.min(lastSeenDistance(number, recent50), 20))) * 5), 0, 100);
  const delayIndex = clamp(Math.round(average(numbers.map(number => lastSeenDistance(number, recent50))) * 4), 0, 100);
  const independenceBase = signal.family === 'ai' ? 78 : signal.kind === 'alternative' ? 52 : 34;
  const independenceIndex = clamp(independenceBase + (mode === 'autonomous' && signal.family === 'ai' ? 14 : 0) + (mode === 'strategies' && signal.family !== 'ai' ? 8 : 0), 0, 100);
  const decisionWeight = clamp(Math.round(signal.score * 0.55 + recentPressure * 0.2 + structuralSupport * 0.15 + clusterStrength * 0.1), 1, 99);
  const whyNow: string[] = [];
  if (recentPressure >= 58) whyNow.push('Pressão recente acima da base');
  if (structuralSupport >= 48) whyNow.push('Suporte estrutural forte nos 500');
  if (clusterStrength >= 55) whyNow.push('Cluster de roda bem definido');
  if (delayIndex >= 46) whyNow.push('Atraso relevante com potencial de reação');
  if (signal.family === 'ai') whyNow.push('Leitura autônoma da IA');
  if (!whyNow.length) whyNow.push('Confluência suficiente para seguir monitorando');

  return {
    structuralSupport,
    recentPressure,
    clusterStrength,
    delayIndex,
    independenceIndex,
    decisionWeight,
    whyNow
  };
}

function fusionOriginal(sample500: number[], recent50: number[]): SuggestedSignal {
  const hot = countHits(fusionCoverage, recent50);
  const alignment = hot / Math.max(recent50.length, 1);
  return buildCoverageSignal({
    strategy: 'Fusion',
    slug: 'fusion',
    family: 'fusion',
    kind: 'original',
    numbers: fusionCoverage,
    score: 48 + hot + alignment * 20,
    summary: 'Estratégia Fusion completa, mostrando a cobertura original por setores e vizinhos.',
    risk: hot >= 14 ? 'low' : 'medium'
  });
}

function fusionCompact(sample500: number[], recent50: number[]): SuggestedSignal {
  const ranked = rankByPressure(fusionCoverage, sample500, recent50, 'under').slice(0, 5).map(x => x.n);
  const pressure = average(ranked.map(number => lastSeenDistance(number, recent50)));
  return buildCoverageSignal({
    strategy: 'Fusion Compacta 5',
    slug: 'fusion-compact',
    family: 'fusion',
    kind: 'alternative',
    numbers: ranked,
    score: 66 + pressure,
    summary: 'Microcobertura dentro da Fusion, priorizando poucas fixas e leitura 500/50.',
    risk: 'medium'
  });
}

function p2Original(sample500: number[], recent50: number[]): SuggestedSignal {
  const hot = countHits(evenCoverage, recent50);
  return buildCoverageSignal({
    strategy: 'P2',
    slug: 'p2',
    family: 'p2',
    kind: 'original',
    numbers: evenCoverage,
    score: 44 + hot,
    summary: 'Estratégia P2 completa, exibindo a cobertura original baseada nos pares da mesa.',
    risk: hot >= 10 ? 'low' : 'medium'
  });
}

function p2Compact(sample500: number[], recent50: number[]): SuggestedSignal {
  const ranked = rankByPressure(evenCoverage, sample500, recent50, 'under').slice(0, 5).map(x => x.n);
  const lateness = average(ranked.map(number => lastSeenDistance(number, recent50)));
  return buildCoverageSignal({
    strategy: 'P2 Compacta 5',
    slug: 'p2-compact',
    family: 'p2',
    kind: 'alternative',
    numbers: ranked,
    score: 60 + lateness,
    summary: 'Seleção compacta dentro da P2, ideal para execução com poucas fixas.',
    risk: 'medium'
  });
}

function s72Original(sample500: number[], recent50: number[]): SuggestedSignal {
  const recentTriggered = recent50.slice(0, 12).some(n => s72Triggers.has(n));
  return buildCoverageSignal({
    strategy: '72',
    slug: 's72',
    family: 's72',
    kind: 'original',
    numbers: evenCoverage,
    score: (recentTriggered ? 66 : 42) + countHits(evenCoverage, recent50),
    summary: 'Estratégia 72 completa, exibindo a cobertura original com leitura dos gatilhos recentes.',
    risk: recentTriggered ? 'low' : 'high'
  });
}

function s72Compact(sample500: number[], recent50: number[]): SuggestedSignal {
  const recentTriggered = recent50.slice(0, 5).some(n => s72Triggers.has(n));
  const ranked = rankByPressure(evenCoverage, sample500, recent50, 'over').slice(0, 5).map(x => x.n);
  return buildCoverageSignal({
    strategy: '72 Compacta 5',
    slug: 's72-compact',
    family: 's72',
    kind: 'alternative',
    numbers: ranked,
    score: (recentTriggered ? 74 : 50) + ranked.length,
    summary: 'Cobertura compacta da 72, mostrando uma leitura alternativa com gatilho recente.',
    risk: recentTriggered ? 'low' : 'high'
  });
}

export const strategyRegistry: Record<string, SignalBuilder> = {
  fusion: fusionOriginal,
  'fusion-compact': fusionCompact,
  p2: p2Original,
  'p2-compact': p2Compact,
  s72: s72Original,
  's72-compact': s72Compact
};

function aiHotSector(sample500: number[], recent50: number[]): SuggestedSignal {
  const hotWindow = wheel5
    .map(numbers => ({ numbers, scoring: scoreWheelWindow(numbers, sample500, recent50) }))
    .sort((a, b) => b.scoring.total - a.scoring.total)[0];

  return buildCoverageSignal({
    strategy: 'IA Setor Quente 5',
    slug: 'ai-hot-sector-5',
    family: 'ai',
    kind: 'autonomous',
    numbers: hotWindow?.numbers || recent50.slice(0, 5),
    score: 74 + (hotWindow?.scoring.total || 0),
    summary: `IA independente detectou pressão acima da base estrutural no setor ${(hotWindow?.numbers || []).join(', ')}, com aceleração forte na janela recente.`,
    risk: (hotWindow?.scoring.recentHits || 0) >= 6 ? 'low' : 'medium'
  });
}

function aiRebound(sample500: number[], recent50: number[]): SuggestedSignal {
  const reboundWindow = wheel5
    .map(numbers => ({ numbers, scoring: scoreWheelWindow(numbers, sample500, recent50) }))
    .sort((a, b) => (b.scoring.structuralGap + b.scoring.freshnessBonus) - (a.scoring.structuralGap + a.scoring.freshnessBonus))[0];
  const reboundStrength = reboundWindow ? reboundWindow.scoring.structuralGap + reboundWindow.scoring.freshnessBonus : 0;
  return buildCoverageSignal({
    strategy: 'IA Reversão Estrutural 5',
    slug: 'ai-rebound-5',
    family: 'ai',
    kind: 'autonomous',
    numbers: reboundWindow?.numbers || fusionCoverage.slice(0, 5),
    score: 68 + reboundStrength,
    summary: `IA independente encontrou atraso recente com forte apoio estrutural no histórico amplo, favorecendo reação em ${(reboundWindow?.numbers || []).join(', ')}.`,
    risk: reboundStrength > 16 ? 'medium' : 'high'
  });
}

function aiCluster(sample500: number[], recent50: number[]): SuggestedSignal {
  const clusterWindow = wheel7
    .map(numbers => ({ numbers, scoring: scoreWheelWindow(numbers, sample500, recent50) }))
    .sort((a, b) => b.scoring.recentHits - a.scoring.recentHits || b.scoring.total - a.scoring.total)[0];
  return buildCoverageSignal({
    strategy: 'IA Cluster da Roda 7',
    slug: 'ai-wheel-cluster-7',
    family: 'ai',
    kind: 'autonomous',
    numbers: clusterWindow?.numbers || fusionCoverage.slice(0, 7),
    score: 70 + ((clusterWindow?.scoring.recentHits || 0) * 3) + ((clusterWindow?.scoring.pressure || 0) * 2),
    summary: `IA independente detectou concentração de vizinhos na roda. O cluster ${(clusterWindow?.numbers || []).join(', ')} domina o fluxo recente e ganhou força própria.`,
    risk: (clusterWindow?.scoring.recentHits || 0) >= 7 ? 'low' : 'medium'
  });
}

function aiLastFlowNeighbors(sample500: number[], recent50: number[]): SuggestedSignal {
  const last12 = recent50.slice(0, 12);
  const repeatedTarget = recent50.find(number => countOccurrences(number, last12) >= 2) ?? recent50[0] ?? 0;
  const repeatIndex = EURO_WHEEL.indexOf(repeatedTarget);
  const neighbors = repeatIndex >= 0
    ? [-2, -1, 0, 1, 2].map(offset => EURO_WHEEL[(repeatIndex + offset + EURO_WHEEL.length) % EURO_WHEEL.length])
    : recent50.slice(0, 5);
  const repeatPressure = countHits(neighbors, last12);
  return buildCoverageSignal({
    strategy: 'IA Vizinhos do Último Fluxo',
    slug: 'ai-last-flow-neighbors',
    family: 'ai',
    kind: 'autonomous',
    numbers: Array.from(new Set(neighbors)),
    score: 64 + repeatPressure * 4 + countHits(neighbors, recent50),
    summary: `IA independente percebeu persistência em torno do fluxo recente da roda e montou vizinhos operacionais em ${Array.from(new Set(neighbors)).join(', ')}.`,
    risk: repeatPressure >= 3 ? 'medium' : 'high'
  });
}

function aiDelayBalance(sample500: number[], recent50: number[]): SuggestedSignal {
  const delayedNumbers = Array.from(new Set(sample500))
    .map(number => ({ number, delay: lastSeenDistance(number, recent50), base: countOccurrences(number, sample500) }))
    .sort((a, b) => (b.delay + b.base * 0.45) - (a.delay + a.base * 0.45))
    .slice(0, 5)
    .map(entry => entry.number);
  const delayMedian = median(delayedNumbers.map(number => lastSeenDistance(number, recent50)));
  return buildCoverageSignal({
    strategy: 'IA Atraso Balanceado 5',
    slug: 'ai-delay-balance-5',
    family: 'ai',
    kind: 'autonomous',
    numbers: delayedNumbers,
    score: 60 + delayMedian * 1.8,
    summary: `IA independente selecionou números com atraso relevante, mas ainda sustentados no histórico estrutural. Cobertura balanceada em ${delayedNumbers.join(', ')}.`,
    risk: delayMedian >= 12 ? 'medium' : 'high'
  });
}

function aiSectorBalance(sample500: number[], recent50: number[]): SuggestedSignal {
  const sectors = wheel7.map(numbers => {
    const recentHits = countHits(numbers, recent50);
    const baseHits = countHits(numbers, sample500);
    const balance = recentHits * 2 - Math.abs(baseHits / Math.max(sample500.length, 1) * recent50.length - recentHits);
    const neighborFreshness = average(numbers.map(number => lastSeenDistance(number, recent50)));
    return { numbers, balance, neighborFreshness };
  }).sort((a, b) => (b.balance + b.neighborFreshness * 0.2) - (a.balance + a.neighborFreshness * 0.2))[0];
  return buildCoverageSignal({
    strategy: 'IA Setor Balanceado 7',
    slug: 'ai-sector-balance-7',
    family: 'ai',
    kind: 'autonomous',
    numbers: sectors?.numbers || evenCoverage.slice(0, 7),
    score: 66 + (sectors?.balance || 0) * 3 + (sectors?.neighborFreshness || 0) * 0.4,
    summary: `IA independente combinou pressão, equilíbrio estrutural e frescor de vizinhos para destacar ${(sectors?.numbers || []).join(', ')} como setor operacional.`,
    risk: (sectors?.balance || 0) >= 6 ? 'low' : 'medium'
  });
}

export const autonomousRegistry: Record<string, SignalBuilder> = {
  'ai-hot-sector-5': aiHotSector,
  'ai-rebound-5': aiRebound,
  'ai-wheel-cluster-7': aiCluster,
  'ai-last-flow-neighbors': aiLastFlowNeighbors,
  'ai-delay-balance-5': aiDelayBalance,
  'ai-sector-balance-7': aiSectorBalance
};

function computePerformanceFromBuilder(historyRecentFirst: number[], builder: SignalBuilder, galeCount = 0, sampleLimit = 36) {
  const usableHistory = historyRecentFirst.filter(n => Number.isInteger(n) && n >= 0 && n <= 36).slice(0, 500);
  let wins = 0;
  let losses = 0;

  for (let i = 0; i < usableHistory.length - 1 && wins + losses < sampleLimit; i += 1) {
    const context = usableHistory.slice(i + 1, i + 1 + 500);
    if (context.length < 24) continue;
    const signal = normalizeSignal(builder(context, context.slice(0, 50)));
    const galeWindow = usableHistory.slice(Math.max(0, i - galeCount), i + 1);
    const hit = galeWindow.some(n => signal.numbers.includes(n));
    if (hit) wins += 1;
    else losses += 1;
  }

  const total = wins + losses;
  const winRate = total ? Math.round((wins / total) * 1000) / 10 : 0;
  const defeatRate = total ? Math.round((losses / total) * 1000) / 10 : 0;
  return {
    wins,
    losses,
    winRate,
    victoryIndex: winRate,
    defeatIndex: defeatRate,
    sampleSize: total,
    galeCount
  };
}

function buildRegistrySignals(registry: Record<string, SignalBuilder>, slugs: string[], sample500: number[], recent50: number[], galeCount = 0) {
  return slugs
    .filter(slug => registry[slug])
    .map(slug => {
      const signal = normalizeSignal(registry[slug](sample500, recent50));
      return {
        ...signal,
        performance: computePerformanceFromBuilder(sample500, registry[slug], galeCount)
      } satisfies SuggestedSignal;
    });
}


function resolveAdaptiveProfile(sample500: number[], recent50: number[], adaptiveMode: AdaptiveAiProfile | undefined): Exclude<AdaptiveAiProfile, 'auto'> {
  if (adaptiveMode && adaptiveMode !== 'auto') return adaptiveMode;
  const recent = recent50.slice(0, 18);
  const uniqueRatio = recent.length ? new Set(recent).size / recent.length : 0;
  const repeatedRatio = recent.length ? 1 - uniqueRatio : 0;
  const zeroToTwelvePressure = recent.filter(number => number <= 12).length / Math.max(recent.length, 1);
  const clusterCandidate = wheel7
    .map(numbers => countHits(numbers, recent))
    .sort((a, b) => b - a)[0] || 0;
  if (repeatedRatio >= 0.42 || clusterCandidate >= 5 || zeroToTwelvePressure >= 0.5) return 'aggressive';
  if (uniqueRatio >= 0.82) return 'conservative';
  return 'balanced';
}

function computeMemoryPenalties(signal: SuggestedSignal, memory: TableAiMemorySnapshot | undefined, profile: Exclude<AdaptiveAiProfile, 'auto'>) {
  const candidateHistory = memory?.recentCandidateSlugs || [];
  const repeatHits = candidateHistory.filter(slug => slug === signal.slug).length;
  const overlapHits = (memory?.recentWinningNumbers || []).filter(number => signal.numbers.includes(number)).length;
  const profilePenalty = profile === 'conservative' ? 10 : profile === 'balanced' ? 7 : 4;
  const repetitionPenalty = repeatHits * profilePenalty;
  const memoryPenalty = overlapHits * (profile === 'conservative' ? 2.4 : profile === 'balanced' ? 1.8 : 1.2);
  const stabilityIndex = clamp(Math.round(100 - repetitionPenalty * 1.3 - memoryPenalty * 1.1 + ((memory?.recentDecisionWeights || []).length ? average(memory!.recentDecisionWeights) * 0.18 : 0)), 0, 100);
  return { repetitionPenalty, memoryPenalty, stabilityIndex };
}

function applyAdaptiveProfile(signal: SuggestedSignal, profile: Exclude<AdaptiveAiProfile, 'auto'>, diagnostics: ReturnType<typeof diagnoseSignal>) {
  const lowRiskBoost = signal.risk === 'low' ? 8 : signal.risk === 'medium' ? 3 : -5;
  const pressureBoost = Math.round((diagnostics.recentPressure || 0) * 0.12);
  const structuralBoost = Math.round((diagnostics.structuralSupport || 0) * 0.08);
  const clusterBoost = Math.round((diagnostics.clusterStrength || 0) * 0.08);
  if (profile === 'conservative') return lowRiskBoost + structuralBoost + Math.round((signal.performance?.victoryIndex || 0) * 0.08);
  if (profile === 'aggressive') return pressureBoost + clusterBoost + (signal.family === 'ai' ? 10 : 2);
  return Math.round((lowRiskBoost + pressureBoost + structuralBoost) / 2) + (signal.family === 'ai' ? 4 : 1);
}

function diversifySignals(items: SuggestedSignal[]) {
  const chosen: SuggestedSignal[] = [];
  for (const candidate of items) {
    const overlap = chosen.some(existing => {
      const shared = candidate.numbers.filter(number => existing.numbers.includes(number)).length;
      return shared >= Math.min(candidate.numbers.length, existing.numbers.length) - 1 && candidate.slug !== existing.slug;
    });
    if (!overlap || chosen.length < 3) chosen.push(candidate);
    if (chosen.length >= 8) break;
  }
  return chosen;
}

function scoreSignalForDecision(signal: SuggestedSignal, mode: DecisionMode, profile: Exclude<AdaptiveAiProfile, 'auto'>, memory: TableAiMemorySnapshot | undefined, diagnostics: ReturnType<typeof diagnoseSignal>) {
  const performanceBoost = (signal.performance?.victoryIndex || 0) * 0.12;
  const sampleBoost = Math.min((signal.performance?.sampleSize || 0) / 4, 8);
  const aiBoost = signal.family === 'ai' ? (mode === 'autonomous' ? 18 : 10) : (mode === 'hybrid' ? -2 : 0);
  const originalPenalty = signal.kind === 'original' ? 4 : 0;
  const riskPenalty = signal.risk === 'high' ? 8 : signal.risk === 'medium' ? 4 : 0;
  const { repetitionPenalty, memoryPenalty } = computeMemoryPenalties(signal, memory, profile);
  const adaptiveBoost = applyAdaptiveProfile(signal, profile, diagnostics);
  return clamp(Math.round(signal.score + performanceBoost + sampleBoost + aiBoost + adaptiveBoost - originalPenalty - riskPenalty - repetitionPenalty - memoryPenalty), 1, 99);
}

export function analyzeTable(input: AnalyzeTableInput): SuggestedSignal[] {
  const sample500 = sanitize(input.results500).slice(0, 500);
  const recent50 = sanitize(input.recent50).slice(0, 50);
  const galeCount = input.galeCount ?? 0;
  const mode = input.decisionMode ?? 'autonomous';
  const adaptiveProfile = resolveAdaptiveProfile(sample500, recent50, input.aiAdaptiveMode);
  const memory = input.tableMemory;
  const requested = input.enabledStrategies?.length ? input.enabledStrategies : defaultStrategyOrder;
  const uniqueRequested = Array.from(new Set(requested)).filter(slug => strategyRegistry[slug]);

  const strategySignals = buildRegistrySignals(strategyRegistry, uniqueRequested, sample500, recent50, galeCount);
  const autonomousSignals = buildRegistrySignals(autonomousRegistry, defaultAutonomousOrder, sample500, recent50, galeCount);

  const selected = mode === 'strategies'
    ? strategySignals
    : mode === 'autonomous'
      ? autonomousSignals
      : [...autonomousSignals, ...strategySignals];

  const scored = selected
    .map(signal => {
      const diagnostics = diagnoseSignal(signal, sample500, recent50, mode);
      const score = scoreSignalForDecision(signal, mode, adaptiveProfile, memory, diagnostics);
      const penalties = computeMemoryPenalties(signal, memory, adaptiveProfile);
      const scoredSignal = {
        ...signal,
        score,
        diagnostics: {
          ...diagnostics,
          ...penalties,
          adaptiveProfile
        }
      } satisfies SuggestedSignal;
      return scoredSignal;
    })
    .sort((a, b) => (b.diagnostics?.decisionWeight || b.score) - (a.diagnostics?.decisionWeight || a.score) || (b.performance?.victoryIndex || 0) - (a.performance?.victoryIndex || 0));

  return diversifySignals(scored);
}
