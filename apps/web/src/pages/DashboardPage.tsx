import React, { useEffect, useMemo, useState } from 'react';
import type { AdaptiveAiProfile, BridgeSnapshot, DashboardOverview, SuggestedSignal } from '@qra/shared';
import { ConfidenceBar, MetricCard, PageHeader, RouletteBall, RouletteSpinner, StatusBadge } from '@qra/ui';
import { api, postApi } from '../lib/api';
import { loadOperatorSettings, type OperatorSettings } from '../lib/operatorSettings';

interface LiveDashboardResponse {
  ok: boolean;
  data: {
    overview: DashboardOverview;
    snapshot: BridgeSnapshot;
  };
}

type SignalState = 'observing' | 'arming' | 'confirmed' | 'enter_now' | 'cooldown';

interface BotGuardMemory {
  tableId: string;
  candidateSignature?: string;
  candidateCycles: number;
  lastConfirmed?: {
    signature: string;
    strategySlug?: string;
    anchor: number[];
    createdAt: number;
    state: 'confirmed' | 'enter_now';
  };
}

function getAdaptiveProfileLabel(profile?: AdaptiveAiProfile | string) {
  switch (profile) {
    case 'conservative': return 'Conservador';
    case 'aggressive': return 'Agressivo';
    case 'balanced': return 'Equilibrado';
    default: return 'Auto';
  }
}

interface OperationalDecision {
  state: SignalState;
  signal: SuggestedSignal | null;
  reason: string;
  cooldownSpinsLeft: number;
  candidateCycles: number;
  checklistApproved: number;
}

const BOT_GUARD_STORAGE_KEY = 'qra.bot.guard.memory';

function getSignalTone(score: number) {
  if (score >= 80) return 'success' as const;
  if (score >= 60) return 'info' as const;
  if (score >= 40) return 'warning' as const;
  return 'danger' as const;
}

function getStatusLabel(score: number) {
  if (score >= 80) return 'Entrada forte';
  if (score >= 60) return 'Entrada validada';
  if (score >= 40) return 'Observação ativa';
  return 'Baixa prioridade';
}

function buildSignalSignature(signal: SuggestedSignal | null | undefined) {
  if (!signal) return '';
  return `${signal.slug || signal.strategy}|${signal.numbers.join('-')}`;
}

function buildRecentAnchor(recent: number[]) {
  return recent.slice(0, 4);
}

function countSpinsSinceAnchor(anchor: number[] | undefined, currentRecent: number[]) {
  if (!anchor?.length || !currentRecent.length) return Number.POSITIVE_INFINITY;
  const limit = Math.max(0, Math.min(currentRecent.length - anchor.length, 12));
  for (let index = 0; index <= limit; index += 1) {
    const matched = anchor.every((number, offset) => currentRecent[index + offset] === number);
    if (matched) return index;
  }
  return currentRecent.length;
}

function loadBotGuardMemory(tableId?: string | null): BotGuardMemory {
  if (typeof window === 'undefined' || !tableId) return { tableId: tableId || '', candidateCycles: 0 };
  try {
    const raw = window.localStorage.getItem(BOT_GUARD_STORAGE_KEY);
    if (!raw) return { tableId, candidateCycles: 0 };
    const parsed = JSON.parse(raw) as BotGuardMemory;
    if (parsed.tableId !== tableId) return { tableId, candidateCycles: 0 };
    return { ...parsed, tableId };
  } catch {
    return { tableId, candidateCycles: 0 };
  }
}

function saveBotGuardMemory(memory: BotGuardMemory) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(BOT_GUARD_STORAGE_KEY, JSON.stringify(memory));
}

function resolveOperationalDecision(params: {
  signal: SuggestedSignal | null;
  settings: OperatorSettings;
  isOnline: boolean;
  bridgeReady: boolean;
  recent: number[];
  checklistApproved: number;
  memory: BotGuardMemory;
}): OperationalDecision {
  const { signal, settings, isOnline, bridgeReady, recent, checklistApproved, memory } = params;
  if (!signal?.numbers?.length) {
    return { state: 'observing', signal: null, reason: 'Sem leitura operacional suficiente neste momento.', cooldownSpinsLeft: 0, candidateCycles: 0, checklistApproved };
  }

  const signature = buildSignalSignature(signal);
  const candidateCycles = memory.candidateSignature === signature ? memory.candidateCycles : 1;
  const cooldownCount = countSpinsSinceAnchor(memory.lastConfirmed?.anchor, recent);
  const cooldownLeft = Number.isFinite(cooldownCount) ? Math.max(0, settings.entryCooldownSpins - cooldownCount) : 0;
  const sameStrategyCooldownLeft = Number.isFinite(cooldownCount) && memory.lastConfirmed?.strategySlug === (signal.slug || signal.strategy)
    ? Math.max(0, settings.sameStrategyLockSpins - cooldownCount)
    : 0;

  if (!isOnline || !bridgeReady) {
    return { state: 'observing', signal, reason: 'Mesa offline ou bridge ainda não sincronizado. O bot continua apenas observando.', cooldownSpinsLeft: 0, candidateCycles, checklistApproved };
  }

  if (settings.antiSpamEnabled && (cooldownLeft > 0 || sameStrategyCooldownLeft > 0)) {
    const strongestCooldown = Math.max(cooldownLeft, sameStrategyCooldownLeft);
    return {
      state: 'cooldown',
      signal,
      reason: strongestCooldown === cooldownLeft
        ? `Cooldown ativo: aguarde ${strongestCooldown} giro${strongestCooldown > 1 ? 's' : ''} antes de uma nova entrada.`
        : `A mesma estratégia foi usada recentemente. Aguarde ${strongestCooldown} giro${strongestCooldown > 1 ? 's' : ''} para repetir ${signal.strategy}.`,
      cooldownSpinsLeft: strongestCooldown,
      candidateCycles,
      checklistApproved
    };
  }

  if (candidateCycles < settings.stableCyclesRequired) {
    return {
      state: 'arming',
      signal,
      reason: `A leitura ainda precisa repetir por mais ${settings.stableCyclesRequired - candidateCycles} ciclo${settings.stableCyclesRequired - candidateCycles > 1 ? 's' : ''} para evitar spam de entradas.`,
      cooldownSpinsLeft: 0,
      candidateCycles,
      checklistApproved
    };
  }

  if (signal.score < settings.minScoreToConfirm) {
    return {
      state: signal.score >= Math.max(45, settings.minScoreToConfirm - 12) ? 'arming' : 'observing',
      signal,
      reason: `O score atual ainda está abaixo do mínimo configurado (${settings.minScoreToConfirm}+).`,
      cooldownSpinsLeft: 0,
      candidateCycles,
      checklistApproved
    };
  }

  if (checklistApproved < settings.minChecklistToConfirm) {
    return {
      state: 'arming',
      signal,
      reason: `Somente ${checklistApproved}/6 confirmações passaram. O mínimo configurado é ${settings.minChecklistToConfirm}/6.`,
      cooldownSpinsLeft: 0,
      candidateCycles,
      checklistApproved
    };
  }

  if (signal.score >= settings.minScoreToConfirm + 10 && checklistApproved >= settings.minChecklistToConfirm + 1) {
    return { state: 'enter_now', signal, reason: 'Entrada liberada com score forte, checklist alto e leitura estável.', cooldownSpinsLeft: 0, candidateCycles, checklistApproved };
  }

  return { state: 'confirmed', signal, reason: 'Leitura confirmada, mas o painel ainda está aguardando o próximo giro para liberar a execução.', cooldownSpinsLeft: 0, candidateCycles, checklistApproved };
}

function resolveSignalState(signal: SuggestedSignal | null | undefined, isOnline: boolean, bridgeReady: boolean): SignalState {
  if (!signal?.numbers?.length) return 'observing';
  if (signal.score >= 82 && isOnline && bridgeReady) return 'enter_now';
  if (signal.score >= 68 && isOnline) return 'confirmed';
  if (signal.score >= 52) return 'arming';
  return 'observing';
}

function getStateTone(state: SignalState) {
  switch (state) {
    case 'enter_now': return 'success' as const;
    case 'confirmed': return 'info' as const;
    case 'arming': return 'warning' as const;
    case 'cooldown': return 'warning' as const;
    default: return 'neutral' as const;
  }
}

function getStateHeadline(state: SignalState) {
  switch (state) {
    case 'enter_now': return 'ENTRAR AGORA';
    case 'confirmed': return 'ENTRADA CONFIRMADA';
    case 'arming': return 'ENTRADA ARMANDO';
    case 'cooldown': return 'COOLDOWN DO BOT';
    default: return 'AINDA NÃO ENTRAR';
  }
}

function getStateSupport(state: SignalState, galeCount: number) {
  switch (state) {
    case 'enter_now':
      return `A leitura atingiu a confirmação final. Entre no próximo giro com a entrada principal e até ${galeCount} gale${galeCount === 1 ? '' : 's'} se necessário.`;
    case 'confirmed':
      return 'A leitura passou no filtro estrutural e está confirmada. Aguarde a abertura da janela operacional do próximo giro.';
    case 'arming':
      return 'A leitura está próxima da confirmação. O bot ainda está validando força, sincronia e timing da mesa.';
    case 'cooldown':
      return 'O bot travou novas entradas por alguns giros para evitar sinais em sequência curta demais.';
    default:
      return 'A estratégia pode estar boa, mas a janela operacional ainda não ficou clara. O sistema segue apenas observando.';
  }
}

function getActionLabel(state: SignalState) {
  switch (state) {
    case 'enter_now': return 'Executar no próximo giro';
    case 'confirmed': return 'Aguardar fechamento do giro atual';
    case 'arming': return 'Monitorar confirmação final';
    case 'cooldown': return 'Aguardar cooldown';
    default: return 'Sem entrada confirmada';
  }
}

function getActionDetail(state: SignalState) {
  switch (state) {
    case 'enter_now': return 'Cobertura pronta, estratégia definida e mesa validada.';
    case 'confirmed': return 'A cobertura já está montada, mas a janela exata ainda depende do giro atual fechar.';
    case 'arming': return 'Confluência parcial detectada. O painel ainda não liberou o momento operacional.';
    case 'cooldown': return 'Uma entrada recente ainda está protegendo a mesa. O bot não vai empilhar operação em sequência curta.';
    default: return 'Apenas observação no momento. Não entrar até o painel liberar a operação.';
  }
}

function ExecutionStep({ title, description, state }: { title: string; description: string; state: 'active' | 'pending' | 'locked' }) {
  return (
    <div className={`execution-step execution-step-${state}`}>
      <div className="execution-step-top">
        <span className="execution-dot" />
        <strong>{title}</strong>
      </div>
      <span className="muted">{description}</span>
    </div>
  );
}


function TriggerMetric({ label, value, tone = 'neutral' }: { label: string; value: React.ReactNode; tone?: 'success' | 'info' | 'warning' | 'danger' | 'neutral' }) {
  return (
    <div className={`trigger-metric trigger-metric-${tone}`}>
      <span className="label">{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function CandidateRankCard({ item, index, selected }: { item: SuggestedSignal; index: number; selected?: boolean }) {
  const diagnostics = item.diagnostics;
  return (
    <div className={`candidate-rank-card ${selected ? 'selected' : ''}`}>
      <div className="row space-between" style={{ marginBottom: 10, alignItems: 'flex-start' }}>
        <div>
          <div className="label">Candidato #{index + 1}</div>
          <div className="value-medium" style={{ marginTop: 4 }}>{item.strategy}</div>
          <div className="muted">{item.kind === 'autonomous' ? 'IA independente' : item.kind === 'original' ? 'Estratégia base' : 'Leitura alternativa'}</div>
        </div>
        <StatusBadge label={`${Math.round(item.score)} pts`} tone={getSignalTone(item.score)} pulse={selected} />
      </div>
      <div className="candidate-rank-metrics">
        <span className="badge info">Peso {diagnostics?.decisionWeight ?? item.score}</span>
        <span className="badge success">IA {diagnostics?.independenceIndex ?? 0}%</span>
        <span className="badge warning">Pressão {diagnostics?.recentPressure ?? 0}%</span>
        <span className="badge neutral">{getAdaptiveProfileLabel(diagnostics?.adaptiveProfile)}</span>
      </div>
      <div className="balls" style={{ marginTop: 10, marginBottom: 10 }}>
        {item.numbers.slice(0, 8).map((n, i) => <RouletteBall key={`${item.strategy}-${n}-${i}`} number={n} />)}
      </div>
      <div className="candidate-why">
        {(diagnostics?.whyNow || [item.summary]).slice(0, 3).map(reason => (
          <div key={reason} className="candidate-why-item">• {reason}</div>
        ))}
      </div>
      <div className="mini-performance" style={{ marginTop: 10 }}>
        <span className="badge neutral">Memória {diagnostics?.memoryPenalty ?? 0}</span>
        <span className="badge danger">Repetição {diagnostics?.repetitionPenalty ?? 0}</span>
        <span className="badge success">Estabilidade {diagnostics?.stabilityIndex ?? 0}%</span>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const [settings, setSettings] = useState<OperatorSettings>(() => loadOperatorSettings());
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [snapshot, setSnapshot] = useState<BridgeSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [availableSignals, setAvailableSignals] = useState<SuggestedSignal[]>([]);
  const [guardMemory, setGuardMemory] = useState<BotGuardMemory>({ tableId: '', candidateCycles: 0 });
  const [lastLoadedAt, setLastLoadedAt] = useState<number>(Date.now());
  const refreshMs = settings.refreshSeconds * 1000;
  const [countdown, setCountdown] = useState(settings.refreshSeconds);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const response = await api<LiveDashboardResponse>('/dashboard/live');
        if (!mounted) return;
        setData(response.data.overview);
        setSnapshot(response.data.snapshot);
        setLastLoadedAt(Date.now());
        setCountdown(settings.refreshSeconds);
        setError(null);
      } catch {
        if (!mounted) return;
        setError('Não foi possível atualizar o dashboard premium ao vivo.');
      }
    }

    load();
    const timer = window.setInterval(load, refreshMs);
    const countdownTimer = window.setInterval(() => {
      setCountdown(prev => (prev <= 1 ? settings.refreshSeconds : prev - 1));
    }, 1000);

    const onSettingsUpdated = () => setSettings(loadOperatorSettings());
    window.addEventListener('qra:operator-settings-updated', onSettingsUpdated as EventListener);

    return () => {
      mounted = false;
      window.clearInterval(timer);
      window.clearInterval(countdownTimer);
      window.removeEventListener('qra:operator-settings-updated', onSettingsUpdated as EventListener);
    };
  }, [refreshMs, settings.refreshSeconds]);

  useEffect(() => {
    setGuardMemory(loadBotGuardMemory(data?.activeTable?.id));
  }, [data?.activeTable?.id]);

  useEffect(() => {
    let cancelled = false;
    async function loadSignals() {
      const activeId = data?.activeTable?.id;
      const liveEntry = snapshot?.tables.find(item => item.table.id === activeId);
      const results500 = liveEntry?.recentResults || data?.recentResults || [];
      if (!activeId || !results500.length) {
        setAvailableSignals([]);
        return;
      }
      try {
        const response = await postApi<{ ok: boolean; items: SuggestedSignal[] }>('/signals/analyze', {
          tableId: activeId,
          provider: data?.activeTable?.provider || 'evolution',
          results500,
          recent50: results500.slice(0, 50),
          enabledStrategies: settings.enabledStrategies,
          galeCount: settings.galeCount,
          decisionMode: settings.decisionEngineMode,
          aiAdaptiveMode: settings.aiAdaptiveMode
        });
        if (!cancelled) setAvailableSignals(response.items || []);
      } catch {
        if (!cancelled) setAvailableSignals([]);
      }
    }
    loadSignals();
    return () => {
      cancelled = true;
    };
  }, [data?.activeTable?.id, data?.activeTable?.provider, snapshot, data?.recentResults, settings.enabledStrategies, settings.galeCount, settings.decisionEngineMode, settings.aiAdaptiveMode]);

  const activeTable = data?.activeTable;
  const recent = data?.recentResults || [];
  const filteredSignals = useMemo(() => {
    const mode = settings.strategyDisplayMode;
    const families = new Set(settings.enabledFamilies);
    return availableSignals.filter(item => {
      const isAiCandidate = Boolean(item.slug?.startsWith('ai-'));
      const familyOk = item.family ? families.has(item.family) : true;
      const modeOk = isAiCandidate ? settings.decisionEngineMode !== 'strategies' : mode === 'all' ? true : mode === 'originals' ? item.kind === 'original' : item.kind === 'alternative' || item.kind === 'autonomous';
      const strategyOk = isAiCandidate ? settings.enabledFamilies.includes('ai') : item.slug ? settings.enabledStrategies.includes(item.slug as any) : true;
      return familyOk && modeOk && strategyOk;
    });
  }, [availableSignals, settings.enabledFamilies, settings.strategyDisplayMode, settings.enabledStrategies]);

  const rankedCandidates = filteredSignals.slice(0, 3);
  const rawSignal = rankedCandidates[0] || filteredSignals[0] || data?.bestSignal;
  const challengerSignal = rankedCandidates[1] || null;
  const liveTables = useMemo(() => snapshot?.tables.filter(item => item.table.online).length || 0, [snapshot]);
  const ingestCount = snapshot?.lastEventId || 0;
  const lastLoadedLabel = new Date(lastLoadedAt).toLocaleTimeString();
  const bridgeReady = Boolean(snapshot?.tables?.length && ingestCount > 0);
  const rawConfidence = rawSignal?.score ?? 0;
  const baseChecklist = [
    { label: 'Estratégia ativa identificada', ok: Boolean(rawSignal?.strategy) },
    { label: 'Microcobertura operacional montada', ok: Boolean(rawSignal?.numbers?.length) },
    { label: 'Leitura estrutural 500/50 validada', ok: Boolean(rawSignal?.sourceWindow === '500/50' && recent.length >= 20) },
    { label: 'Mesa online e sincronizada', ok: Boolean(activeTable?.online && bridgeReady) },
    { label: 'Score mínimo de confirmação', ok: rawConfidence >= settings.minScoreToConfirm },
    { label: 'Pré-liberação operacional', ok: rawConfidence >= settings.minScoreToConfirm && Boolean(activeTable?.online && bridgeReady) }
  ];

  const baseChecklistCount = baseChecklist.filter(item => item.ok).length;
  const operationalDecision = useMemo(() => resolveOperationalDecision({
    signal: rawSignal || null,
    settings,
    isOnline: Boolean(activeTable?.online),
    bridgeReady,
    recent,
    checklistApproved: baseChecklistCount,
    memory: guardMemory
  }), [rawSignal, settings, activeTable?.online, bridgeReady, recent, baseChecklistCount, guardMemory]);

  const signal = operationalDecision.signal || rawSignal;
  const signalState = operationalDecision.state;
  const confidence = signal?.score ?? 0;
  const signalPerformance = signal?.performance;
  const confirmationChecklist = [
    { label: 'Estratégia ativa identificada', ok: Boolean(signal?.strategy) },
    { label: 'Microcobertura operacional montada', ok: Boolean(signal?.numbers?.length) },
    { label: 'Leitura estrutural 500/50 validada', ok: Boolean(signal?.sourceWindow === '500/50' && recent.length >= 20) },
    { label: 'Mesa online e sincronizada', ok: Boolean(activeTable?.online && bridgeReady) },
    { label: 'Score mínimo de confirmação', ok: confidence >= settings.minScoreToConfirm },
    { label: 'Janela pronta para execução', ok: signalState === 'enter_now' || signalState === 'confirmed' }
  ];
  const confirmationCount = confirmationChecklist.filter(item => item.ok).length;

  useEffect(() => {
    if (!activeTable?.id) return;
    const signalSignature = buildSignalSignature(rawSignal);
    const recentAnchor = buildRecentAnchor(recent);
    setGuardMemory(previous => {
      const current = previous.tableId === activeTable.id ? previous : loadBotGuardMemory(activeTable.id);
      const next: BotGuardMemory = { ...current, tableId: activeTable.id };

      if (!signalSignature) {
        next.candidateSignature = undefined;
        next.candidateCycles = 0;
      } else if (current.candidateSignature === signalSignature) {
        next.candidateCycles = Math.min(current.candidateCycles + 1, 12);
      } else {
        next.candidateSignature = signalSignature;
        next.candidateCycles = 1;
      }

      const spinsSinceLast = countSpinsSinceAnchor(current.lastConfirmed?.anchor, recent);
      if ((operationalDecision.state === 'confirmed' || operationalDecision.state === 'enter_now') && signalSignature) {
        const strategySlug = rawSignal?.slug || rawSignal?.strategy;
        const repeatedTooSoon = settings.antiSpamEnabled && current.lastConfirmed && current.lastConfirmed.strategySlug === strategySlug && spinsSinceLast < settings.sameStrategyLockSpins;
        if (!repeatedTooSoon && (!current.lastConfirmed || current.lastConfirmed.signature !== signalSignature || spinsSinceLast >= settings.entryCooldownSpins)) {
          next.lastConfirmed = {
            signature: signalSignature,
            strategySlug,
            anchor: recentAnchor,
            createdAt: Date.now(),
            state: operationalDecision.state
          };
        }
      }

      saveBotGuardMemory(next);
      return next;
    });
  }, [activeTable?.id, buildSignalSignature(rawSignal), recent.slice(0, 4).join(','), operationalDecision.state, settings.antiSpamEnabled, settings.entryCooldownSpins, settings.sameStrategyLockSpins]);

  const entryWindowLabel = signalState === 'enter_now'
    ? 'Próximo giro liberado'
    : signalState === 'confirmed'
      ? 'Aguardando fechamento do giro atual'
      : signalState === 'arming'
        ? 'Janela em formação'
        : signalState === 'cooldown'
          ? 'Cooldown entre entradas'
          : 'Somente observação';

  const triggerReadiness = Math.max(0, Math.min(100, Math.round((confidence * 0.55) + (confirmationCount / confirmationChecklist.length) * 45)));
  const highlightedEntryNumbers = signal?.numbers?.slice(0, 8) || [];
  const pendingChecklist = confirmationChecklist.filter(item => !item.ok);
  const triggerMetrics = [
    { label: 'Força do gatilho', value: `${triggerReadiness}%`, tone: triggerReadiness >= 82 ? 'success' as const : triggerReadiness >= 65 ? 'info' as const : triggerReadiness >= 45 ? 'warning' as const : 'danger' as const },
    { label: 'Confirmações', value: `${confirmationCount}/${confirmationChecklist.length}`, tone: confirmationCount >= settings.minChecklistToConfirm ? 'success' as const : 'warning' as const },
    { label: 'Estabilidade', value: `${operationalDecision.candidateCycles}/${settings.stableCyclesRequired} ciclos`, tone: operationalDecision.candidateCycles >= settings.stableCyclesRequired ? 'success' as const : 'warning' as const },
    { label: 'Cooldown', value: operationalDecision.cooldownSpinsLeft > 0 ? `${operationalDecision.cooldownSpinsLeft} giros` : 'Livre', tone: operationalDecision.cooldownSpinsLeft > 0 ? 'warning' as const : 'success' as const },
  ];

  const executionSteps = [
    {
      title: 'Entrada principal',
      description: signalState === 'enter_now' ? 'Liberada para o próximo giro.' : signalState === 'confirmed' ? 'Confirmada, aguardando giro.' : 'Ainda não confirmada.',
      state: signalState === 'enter_now' ? 'active' as const : signalState === 'confirmed' ? 'pending' as const : 'locked' as const
    },
    ...Array.from({ length: settings.galeCount }, (_, index) => ({
      title: `Gale ${index + 1}`,
      description: index === 0 ? 'Pronto se a entrada principal falhar.' : 'Escalonamento definido nas configurações.',
      state: signalState === 'enter_now' || signalState === 'confirmed' ? 'pending' as const : 'locked' as const
    }))
  ];

  return (
    <div className="container">
      <PageHeader
        eyebrow="Operação em tempo real"
        title="Painel premium de leitura, validação e entrada"
        description={<>Dashboard comercial conectado ao bridge legado, com leitura viva da mesa, microcobertura estratégica, recorte 500/50 e monitoramento operacional em uma única camada visual.</>}
        aside={
          <div className="hero-actions">
            <a className="button primary" href="/legacy">Abrir legacy integrado</a>
            <a className="button secondary" href="/tables">Ver mesas</a>
          </div>
        }
      />

      <div className="hero-stats" style={{ marginBottom: 18 }}>
        <StatusBadge label={activeTable ? `Mesa ativa: ${activeTable.name}` : 'Sem mesa ativa'} tone={activeTable ? 'success' : 'warning'} pulse={Boolean(activeTable)} />
        <StatusBadge label={`Bridge ${snapshot ? 'sincronizado' : 'aguardando'}`} tone={snapshot ? 'info' : 'warning'} pulse={Boolean(snapshot)} />
        <StatusBadge label={`Auto refresh em ${countdown}s`} tone="neutral" />
      </div>

      <div className={`premium-trigger-shell premium-trigger-shell-${signalState}`}>
        <div className="premium-trigger-main">
          <div className="premium-trigger-badge-row">
            <StatusBadge label="Analisador premium de gatilho" tone="info" />
            <StatusBadge label={getStateHeadline(signalState)} tone={getStateTone(signalState)} pulse={signalState === 'enter_now'} />
            <StatusBadge label={entryWindowLabel} tone={signalState === 'enter_now' ? 'success' : signalState === 'confirmed' ? 'info' : 'warning'} />
          </div>

          <div className="premium-trigger-hero">
            <div>
              <div className="label">Momento operacional</div>
              <h2 className="premium-trigger-title">{signalState === 'enter_now' ? 'Entrada confirmada e liberada' : signalState === 'confirmed' ? 'Entrada confirmada, aguardando o giro' : signalState === 'arming' ? 'Gatilho armando e em validação' : signalState === 'cooldown' ? 'Bot em cooldown para evitar spam' : 'Somente observação premium'}</h2>
              <p className="lead" style={{ marginTop: 0 }}>{operationalDecision.reason}</p>
            </div>
            <div className="premium-trigger-cta">
              <div className="premium-trigger-cta-label">Ação do bot</div>
              <div className="premium-trigger-cta-value">{getActionLabel(signalState)}</div>
              <div className="muted">{signal?.strategy || 'Sem estratégia ativa'} • {activeTable?.name || 'Sem mesa selecionada'}</div>
            </div>
          </div>

          <div className="premium-trigger-metrics">
            {triggerMetrics.map(metric => (
              <TriggerMetric key={metric.label} label={metric.label} value={metric.value} tone={metric.tone} />
            ))}
          </div>

          <div className="premium-trigger-grid">
            <div className="premium-trigger-card">
              <div className="label">Próxima entrada</div>
              <strong className="premium-trigger-card-title">{signalState === 'enter_now' ? 'Entrar agora no próximo giro' : signalState === 'confirmed' ? 'Cobertura pronta, aguarde a virada' : signalState === 'arming' ? 'Ainda não entrar, só monitorar' : signalState === 'cooldown' ? 'Aguardar o cooldown acabar' : 'Sem entrada liberada'}</strong>
              <div className="premium-entry-balls">
                {highlightedEntryNumbers.length ? highlightedEntryNumbers.map((n, i) => <RouletteBall key={`highlight-${n}-${i}`} number={n} />) : <span className="muted">Nenhum número operacional liberado.</span>}
              </div>
              <span className="muted">Estratégia {signal?.strategy || '-'} • plano {settings.galeCount} gale{settings.galeCount === 1 ? '' : 's'} • modelo {settings.galeStyle === 'flat' ? 'fixo' : settings.galeStyle === 'martingale' ? 'progressivo' : 'custom'}</span>
            </div>

            <div className="premium-trigger-card">
              <div className="label">Confirmações que faltam</div>
              <strong className="premium-trigger-card-title">{pendingChecklist.length ? `${pendingChecklist.length} ponto${pendingChecklist.length > 1 ? 's' : ''} ainda pendente${pendingChecklist.length > 1 ? 's' : ''}` : 'Todos os filtros passaram'}</strong>
              <div className="trigger-checklist-mini">
                {pendingChecklist.length ? pendingChecklist.map(item => (
                  <div key={item.label} className="trigger-checklist-mini-item pending">
                    <span className="trigger-checklist-mini-dot" />
                    <span>{item.label}</span>
                  </div>
                )) : (
                  <div className="trigger-checklist-mini-item ok">
                    <span className="trigger-checklist-mini-dot" />
                    <span>Checklist completo. O gatilho já está visível e forte no painel.</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="premium-command-grid" style={{ marginBottom: 18 }}>
        <div className="premium-command-card">
          <span className="premium-command-label">Mesa foco</span>
          <strong className="premium-kpi-value">{activeTable?.name || 'Sem mesa'}</strong>
          <span className="muted">Provider {activeTable?.provider || '-'} • {activeTable?.online ? 'online' : 'offline'}</span>
        </div>
        <div className="premium-command-card">
          <span className="premium-command-label">Janela operacional</span>
          <strong className="premium-kpi-value">{entryWindowLabel}</strong>
          <span className="muted">{getActionLabel(signalState)}</span>
        </div>
        <div className="premium-command-card">
          <span className="premium-command-label">Ingestão ao vivo</span>
          <strong className="premium-kpi-value">{ingestCount}</strong>
          <span className="muted">Eventos ingeridos • {liveTables} mesa(s) viva(s)</span>
        </div>
        <div className="premium-command-card">
          <span className="premium-command-label">Última atualização</span>
          <strong className="premium-kpi-value">{lastLoadedLabel}</strong>
          <span className="muted">Bootstrap {activeTable?.bootstrapCount ?? 0} • refresh {countdown}s</span>
        </div>
      </div>

      <div className="operator-strip card card-highlight" style={{ marginBottom: 16 }}>
        <div className="operator-header">
          <div>
            <div className="eyebrow">Modo operador</div>
            <h2 className="h2" style={{ marginBottom: 6 }}>Entrada recomendada em destaque máximo</h2>
            <div className="muted">Atualizado às {lastLoadedLabel}. Janela curta ligada aos 50 recentes, confluência estrutural e execução com até {settings.galeCount} gale{settings.galeCount === 1 ? '' : 's'}. O bot está mostrando {settings.strategyDisplayMode === 'originals' ? 'as estratégias em si' : settings.strategyDisplayMode === 'alternatives' ? 'outras leituras' : 'todas as leituras'} em modo {settings.decisionEngineMode === 'strategies' ? 'estratégias puras' : settings.decisionEngineMode === 'autonomous' ? 'IA autônoma' : 'híbrido inteligente'}.</div>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <StatusBadge label={`${settings.galeCount} gale${settings.galeCount === 1 ? '' : 's'} configurado${settings.galeCount === 1 ? '' : 's'}`} tone={settings.galeCount ? 'warning' : 'neutral'} />
            <StatusBadge label={`Modo ${settings.strategyDisplayMode === 'originals' ? 'estratégias em si' : settings.strategyDisplayMode === 'alternatives' ? 'outras leituras' : 'todas'}`} tone="info" />
            <StatusBadge label={`Cérebro ${settings.decisionEngineMode === 'strategies' ? 'estratégias' : settings.decisionEngineMode === 'autonomous' ? 'IA autônoma' : 'híbrido'}`} tone="info" />
            <StatusBadge label={`Perfil ${getAdaptiveProfileLabel(rawSignal?.diagnostics?.adaptiveProfile || settings.aiAdaptiveMode)}`} tone="warning" />
            <StatusBadge label={getStatusLabel(confidence)} tone={getSignalTone(confidence)} pulse={confidence >= 60} />
          </div>
        </div>

        <div className={`confirmation-banner confirmation-banner-${signalState}`}>
          <div>
            <div className="label">Confirmação operacional premium</div>
            <h2 className="confirmation-headline">{getStateHeadline(signalState)}</h2>
            <p className="lead" style={{ marginTop: 0, marginBottom: 0 }}>{getStateSupport(signalState, settings.galeCount)}</p>
          </div>
          <div className="confirmation-actions">
            <div className="confirmation-action-card">
              <span className="label">Momento da entrada</span>
              <strong>{entryWindowLabel}</strong>
              <span className="muted">{getActionLabel(signalState)}</span>
            </div>
            <div className="confirmation-action-card">
              <span className="label">Checklist aprovado</span>
              <strong>{confirmationCount}/{confirmationChecklist.length}</strong>
              <span className="muted">{signal?.strategy || 'Sem estratégia ativa'}</span>
            </div>
            <div className="confirmation-action-card">
              <span className="label">Ação do bot</span>
              <strong>{getActionLabel(signalState)}</strong>
              <span className="muted">{getActionDetail(signalState)}</span>
            </div>
            <div className="confirmation-action-card">
              <span className="label">Freio do bot</span>
              <strong>{settings.antiSpamEnabled ? 'Anti-spam ativo' : 'Sem freio'}</strong>
              <span className="muted">{operationalDecision.reason}</span>
            </div>
          </div>
        </div>

        <div className="operator-grid operator-grid-premium">
          <RouletteSpinner
            winningNumber={activeTable?.lastSpinNumber ?? recent[0] ?? null}
            recentNumbers={recent}
            spinKey={`${activeTable?.lastSpinNumber ?? 'idle'}-${snapshot?.lastEventId ?? 0}`}
          />

          <div className="operator-main card-soft">
            <div className="entry-panel-head">
              <div>
                <div className="label">Estratégia da entrada</div>
                <div className="value-medium" style={{ marginTop: 6 }}>{signal?.strategy || 'Aguardando estratégia ativa'}</div>
              </div>
              <StatusBadge label={signal?.risk ? `Risco ${signal.risk}` : 'Sem risco definido'} tone={getSignalTone(confidence)} />
            </div>

            <p className="lead" style={{ margin: '12px 0 0' }}>{signal?.summary || 'O sistema segue monitorando a mesa até surgir uma confluência operacional forte.'}</p>

            <div className="premium-analyzer-panel">
              <div className="premium-analyzer-header">
                <div>
                  <div className="label">Analisador premium do gatilho</div>
                  <strong className="premium-analyzer-title">{signalState === 'enter_now' ? 'Gatilho visível e totalmente liberado' : signalState === 'confirmed' ? 'Gatilho confirmado, aguardando o ponto ideal' : signalState === 'arming' ? 'Gatilho em construção, ainda sem entrada' : signalState === 'cooldown' ? 'Gatilho travado pelo freio do bot' : 'Gatilho ainda fraco para operação'}</strong>
                  <span className="muted">{settings.decisionEngineMode === 'strategies' ? 'Leitura baseada apenas nas estratégias selecionadas.' : settings.decisionEngineMode === 'autonomous' ? 'Leitura IA autônoma por pressão, atraso, cluster da roda e vizinhos.' : 'Leitura híbrida: estratégias + IA de setores, pressão e vizinhos.'}</span>
                </div>
                <StatusBadge label={`${triggerReadiness}% pronto`} tone={triggerReadiness >= 82 ? 'success' : triggerReadiness >= 65 ? 'info' : triggerReadiness >= 45 ? 'warning' : 'danger'} pulse={triggerReadiness >= 82} />
              </div>
              <div className="premium-analyzer-columns">
                <div className="premium-analyzer-card">
                  <span className="label">Quando entrar</span>
                  <strong>{getActionLabel(signalState)}</strong>
                  <span className="muted">{entryWindowLabel}</span>
                </div>
                <div className="premium-analyzer-card">
                  <span className="label">Estratégia liberada</span>
                  <strong>{signal?.strategy || 'Sem estratégia'}</strong>
                  <span className="muted">{signal?.kind === 'original' ? 'Estratégia em si' : signal?.kind === 'autonomous' ? 'Leitura IA independente' : signal?.kind === 'alternative' ? 'Leitura alternativa' : 'Sem classificação'}</span>
                </div>
                <div className="premium-analyzer-card">
                  <span className="label">Possíveis números</span>
                  <strong>{signal?.numbers?.length || 0} números</strong>
                  <span className="muted">Cobertura pronta para execução visual</span>
                </div>
              </div>
              <div className="premium-ai-reason">
                <span className="label">Decisão da IA</span>
                <strong>{signal?.strategy || 'Sem decisão principal'}</strong>
                <span className="muted">{signal?.summary || 'O motor ainda não encontrou um cenário claro.'}</span>
                <div className="candidate-rank-metrics" style={{ marginTop: 10 }}>
                  <span className="badge info">Estrutural {signal?.diagnostics?.structuralSupport ?? 0}%</span>
                  <span className="badge warning">Pressão {signal?.diagnostics?.recentPressure ?? 0}%</span>
                  <span className="badge success">Independência {signal?.diagnostics?.independenceIndex ?? 0}%</span>
                </div>
              </div>
            </div>

            <div style={{ marginTop: 16 }}>
              <ConfidenceBar score={confidence} />
            </div>

            <div className="performance-strip">
              <div className="performance-chip success">Vitórias <strong>{signalPerformance?.wins ?? 0}</strong></div>
              <div className="performance-chip danger">Derrotas <strong>{signalPerformance?.losses ?? 0}</strong></div>
              <div className="performance-chip info">Índice de vitória <strong>{signalPerformance?.victoryIndex ?? 0}%</strong></div>
              <div className="performance-chip warning">Índice de derrota <strong>{signalPerformance?.defeatIndex ?? 0}%</strong></div>
              <div className="performance-chip neutral">Amostra <strong>{signalPerformance?.sampleSize ?? 0}</strong></div>
            </div>

            <div className="entry-timing-grid">
              <div className="entry-timing-card">
                <span className="label">Estado do sinal</span>
                <strong>{getStateHeadline(signalState)}</strong>
                <span className="muted">{getActionDetail(signalState)}</span>
              </div>
              <div className="entry-timing-card">
                <span className="label">Momento operacional</span>
                <strong>{entryWindowLabel}</strong>
                <span className="muted">Mesa {activeTable?.online ? 'online' : 'offline'} • bridge {bridgeReady ? 'sincronizado' : 'aguardando'}</span>
              </div>
              <div className="entry-timing-card">
                <span className="label">Plano de execução</span>
                <strong>Entrada + {settings.galeCount} gale{settings.galeCount === 1 ? '' : 's'}</strong>
                <span className="muted">Modelo {settings.galeStyle === 'flat' ? 'fixo' : settings.galeStyle === 'martingale' ? 'progressivo' : 'custom'} • {settings.galeCycleMode === 'stop_on_win' ? 'para no win' : 'ciclo completo'}</span>
              </div>
            </div>

            <div className="bot-guard-grid">
              <div className="entry-timing-card">
                <span className="label">Freio entre entradas</span>
                <strong>{settings.entryCooldownSpins} giro{settings.entryCooldownSpins > 1 ? 's' : ''}</strong>
                <span className="muted">{settings.antiSpamEnabled ? (operationalDecision.cooldownSpinsLeft > 0 ? `Faltam ${operationalDecision.cooldownSpinsLeft} giro${operationalDecision.cooldownSpinsLeft > 1 ? 's' : ''} para nova entrada.` : 'Cooldown liberado.') : 'Filtro anti-spam desativado.'}</span>
              </div>
              <div className="entry-timing-card">
                <span className="label">Estabilidade da leitura</span>
                <strong>{operationalDecision.candidateCycles}/{settings.stableCyclesRequired} ciclo{settings.stableCyclesRequired > 1 ? 's' : ''}</strong>
                <span className="muted">O bot exige repetição da mesma leitura antes de confirmar a operação.</span>
              </div>
              <div className="entry-timing-card">
                <span className="label">Motivo do estado atual</span>
                <strong>{signalState === 'cooldown' ? 'Bloqueio anti-spam' : signalState === 'arming' ? 'Confirmação em andamento' : signalState === 'confirmed' ? 'Entrada filtrada' : signalState === 'enter_now' ? 'Janela liberada' : 'Somente observação'}</strong>
                <span className="muted">{operationalDecision.reason}</span>
              </div>
            </div>

            <div className="entry-focus-panel">
              <div className="entry-focus-copy">
                <div className="label">Entrada atual</div>
                <h3 className="h2" style={{ marginTop: 8, marginBottom: 10 }}>{signalState === 'enter_now' ? 'Entrar no próximo giro' : signalState === 'confirmed' ? 'Entrada confirmada, aguarde o giro' : signalState === 'arming' ? 'Aguardando confirmação final' : 'Ainda não entrar'}</h3>
                <p className="muted" style={{ marginTop: 0 }}>Essa leitura já mostra a estratégia, a microcobertura operacional e a sequência de execução definida nas configurações.</p>
                <div className="gale-plan">
                  <span className="label">Plano da entrada</span>
                  <strong>Entrada principal + {settings.galeCount} gale{settings.galeCount === 1 ? '' : 's'}</strong>
                  <span className="muted">Modelo {settings.galeStyle === 'flat' ? 'fixo' : settings.galeStyle === 'martingale' ? 'progressivo' : 'custom'} • {settings.galeCycleMode === 'stop_on_win' ? 'para no win' : 'ciclo completo'}</span>
                  <span className="muted">Bot mostrando {settings.strategyDisplayMode === 'originals' ? 'estratégias em si' : settings.strategyDisplayMode === 'alternatives' ? 'outras leituras' : 'todas as leituras'} • Famílias {settings.enabledFamilies.map(f => f === 's72' ? '72' : f.toUpperCase()).join(', ')}</span>
                  <span className="muted">Estratégias individuais ligadas: {settings.enabledStrategies.join(', ')}</span>
                </div>
              </div>
              <div className="balls operator-balls entry-balls" style={{ marginTop: 12 }}>
                {signal?.numbers?.length ? signal.numbers.map(n => <RouletteBall key={n} number={n} />) : <span className="muted">Sem entrada pronta.</span>}
              </div>
            </div>

            <div className="execution-strip">
              {executionSteps.map(step => (
                <ExecutionStep key={step.title} title={step.title} description={step.description} state={step.state} />
              ))}
            </div>

            <div className="operator-meta">
              <div>
                <div className="label">Mesa</div>
                <strong>{activeTable?.name || '-'}</strong>
              </div>
              <div>
                <div className="label">Provider</div>
                <strong>{activeTable?.provider || '-'}</strong>
              </div>
              <div>
                <div className="label">Bootstrap</div>
                <strong>{activeTable?.bootstrapCount ?? 0}</strong>
              </div>
              <div>
                <div className="label">Último número</div>
                <strong>{activeTable?.lastSpinNumber ?? '-'}</strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      {error ? <div className="card"><p>{error}</p></div> : null}

      {!data ? <div className="card">Carregando dados vivos da roleta...</div> : (
        <>
          <div className="kpi-grid">
            <MetricCard label="Mesa ativa" value={activeTable?.name || 'Nenhuma'} />
            <MetricCard label="Mesas online" value={data.totalTablesOnline} />
            <MetricCard label="Eventos ingeridos" value={ingestCount} />
          </div>

          <div className="signal-layout" style={{ marginTop: 16 }}>
            <div className="card card-highlight signal-card">
              <div className="row space-between" style={{ marginBottom: 12 }}>
                <div>
                  <div className="eyebrow">Melhor oportunidade</div>
                  <h2 className="h2">{signal?.strategy || 'Sem sinal pronto'}</h2>
                  <div className="muted">Fonte analítica: {signal?.sourceWindow || '500/50'}</div>
                </div>
                <StatusBadge label={getStatusLabel(confidence)} tone={getSignalTone(confidence)} pulse={confidence >= 60} />
              </div>
              <p className="lead" style={{ marginTop: 0, marginBottom: 16 }}>
                {signal?.summary || 'Aguardando confluência forte para montar a entrada premium.'}
              </p>

              <div className="label" style={{ marginBottom: 8 }}>Números para entrar</div>
              <div className="balls" style={{ marginBottom: 16 }}>
                {signal?.numbers?.length ? signal.numbers.map(n => <RouletteBall key={n} number={n} />) : <span className="muted">Sem números definidos.</span>}
              </div>

              <div className="stat-row performance-stat-row">
                <div className="card-soft metric-small">
                  <span className="label">Vitórias</span>
                  <span className="value-medium">{signalPerformance?.wins ?? 0}</span>
                </div>
                <div className="card-soft metric-small">
                  <span className="label">Derrotas</span>
                  <span className="value-medium">{signalPerformance?.losses ?? 0}</span>
                </div>
                <div className="card-soft metric-small">
                  <span className="label">Vitória %</span>
                  <span className="value-medium">{signalPerformance?.victoryIndex ?? 0}%</span>
                </div>
                <div className="card-soft metric-small">
                  <span className="label">Derrota %</span>
                  <span className="value-medium">{signalPerformance?.defeatIndex ?? 0}%</span>
                </div>
              </div>

              <div className="stat-row">
                <div className="card-soft metric-small">
                  <span className="label">Provider</span>
                  <span className="value-medium">{activeTable?.provider || '-'}</span>
                </div>
                <div className="card-soft metric-small">
                  <span className="label">Bootstrap</span>
                  <span className="value-medium">{activeTable?.bootstrapCount ?? 0} números</span>
                </div>
                <div className="card-soft metric-small">
                  <span className="label">Mesas vivas</span>
                  <span className="value-medium">{liveTables}</span>
                </div>
              </div>
            </div>

            <div className="card">
              <div className="row space-between" style={{ marginBottom: 10 }}>
                <h2 className="h2">50 recentes</h2>
                <StatusBadge label="Janela curta" tone="info" />
              </div>
              <div className="recent-grid">
                {recent.slice(0, 24).map((n, i) => <RouletteBall key={`${n}-${i}`} number={n} />)}
              </div>
              <div className="card-soft" style={{ marginTop: 16 }}>
                <div className="label">Leitura da mesa atual</div>
                <div style={{ marginTop: 8 }} className="muted">
                  Último número: <strong style={{ color: 'white' }}>{activeTable?.lastSpinNumber ?? '-'}</strong>
                  {' • '}Atualização: <strong style={{ color: 'white' }}>{snapshot?.generatedAt ? new Date(snapshot.generatedAt).toLocaleTimeString() : '-'}</strong>
                </div>
              </div>
            </div>
          </div>

          <div className="confirmation-layout" style={{ marginTop: 16 }}>
            <div className="card">
              <div className="row space-between" style={{ marginBottom: 12 }}>
                <div>
                  <div className="eyebrow">Confirmação operacional</div>
                  <h2 className="h2">Checklist de liberação da entrada</h2>
                </div>
                <StatusBadge label={`${confirmationCount}/${confirmationChecklist.length} aprovado${confirmationCount === 1 ? '' : 's'}`} tone={getStateTone(signalState)} pulse={signalState === 'enter_now'} />
              </div>
              <div className="checklist-grid">
                {confirmationChecklist.map(item => (
                  <div key={item.label} className={`checklist-item ${item.ok ? 'ok' : 'pending'}`}>
                    <span className="checklist-dot" />
                    <div>
                      <strong>{item.label}</strong>
                      <div className="muted">{item.ok ? 'Validado pelo motor operacional' : 'Ainda em validação pelo painel'}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="card">
              <div className="row space-between" style={{ marginBottom: 12 }}>
                <div>
                  <div className="eyebrow">Linha de execução</div>
                  <h2 className="h2">Sequência da operação</h2>
                </div>
                <StatusBadge label={getActionLabel(signalState)} tone={getStateTone(signalState)} />
              </div>
              <div className="execution-stack">
                {executionSteps.map(step => (
                  <ExecutionStep key={`stack-${step.title}`} title={step.title} description={step.description} state={step.state} />
                ))}
              </div>
            </div>
          </div>

          <div className="card" style={{ marginTop: 16 }}>
            <div className="row space-between" style={{ marginBottom: 12 }}>
              <div>
                <div className="eyebrow">Modo de estratégias do bot</div>
                <h2 className="h2">O que o bot está mostrando agora</h2>
              </div>
              <StatusBadge label={`${filteredSignals.length} leitura${filteredSignals.length === 1 ? '' : 's'} disponível${filteredSignals.length === 1 ? '' : 'eis'}`} tone="info" />
            </div>

            <div className="row" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
              <span className="badge info">{settings.strategyDisplayMode === 'originals' ? 'Estratégias em si' : settings.strategyDisplayMode === 'alternatives' ? 'Outras leituras' : 'Todas as leituras'}</span>
              {settings.enabledFamilies.map(item => (
                <span className="badge success" key={item}>{item === 's72' ? '72' : item === 'ai' ? 'IA' : item.toUpperCase()}</span>
              ))}
            </div>

            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
              {filteredSignals.length ? filteredSignals.map(item => (
                <div className="card-soft" key={`${item.strategy}-${item.kind}`}>
                  <div className="row space-between" style={{ marginBottom: 10 }}>
                    <div>
                      <div className="label">{item.kind === 'original' ? 'Estratégia em si' : item.kind === 'autonomous' ? 'IA independente' : 'Outra leitura'}</div>
                      <div className="value-medium" style={{ marginTop: 4 }}>{item.strategy}</div>
                    </div>
                    <StatusBadge label={`${Math.round(item.score)} pts`} tone={getSignalTone(item.score)} />
                  </div>
                  <p className="muted" style={{ minHeight: 48 }}>{item.summary}</p>
                  <div className="mini-performance">
                    <span className="badge success">W {item.performance?.wins ?? 0}</span>
                    <span className="badge danger">L {item.performance?.losses ?? 0}</span>
                    <span className="badge info">{item.performance?.victoryIndex ?? 0}%</span>
                  </div>
                  <div className="balls" style={{ marginTop: 10 }}>
                    {item.numbers.slice(0, 12).map(n => <RouletteBall key={`${item.strategy}-${n}`} number={n} />)}
                  </div>
                </div>
              )) : <div className="empty-state"><div className="h2">Nenhuma leitura disponível</div><p className="muted">Ajuste o modo em Configurações para mostrar as estratégias em si, outras leituras ou todas.</p></div>}
            </div>
          </div>

          <div className="card" style={{ marginTop: 16 }}>
            <div className="row space-between" style={{ marginBottom: 12 }}>
              <div>
                <div className="eyebrow">Ranking premium da IA</div>
                <h2 className="h2">Top 3 cenários antes da confirmação</h2>
              </div>
              <StatusBadge label={`${rankedCandidates.length} candidato${rankedCandidates.length === 1 ? '' : 's'}`} tone="info" />
            </div>

            {rankedCandidates.length ? (
              <>
                <div className="candidate-rank-grid">
                  {rankedCandidates.map((item, index) => (
                    <CandidateRankCard key={`${item.slug || item.strategy}-${index}`} item={item} index={index} selected={index === 0} />
                  ))}
                </div>

                <div className="candidate-comparison">
                  <div className="candidate-comparison-block winner">
                    <span className="label">Cenário vencedor</span>
                    <strong>{rawSignal?.strategy || 'Sem decisão'}</strong>
                    <span className="muted">{rawSignal?.diagnostics?.whyNow?.join(' • ') || rawSignal?.summary || 'Sem justificativa disponível.'}</span>
                    <span className="muted">Perfil {getAdaptiveProfileLabel(rawSignal?.diagnostics?.adaptiveProfile)} • Estabilidade {rawSignal?.diagnostics?.stabilityIndex ?? 0}% • Penalidade de repetição {rawSignal?.diagnostics?.repetitionPenalty ?? 0}</span>
                  </div>
                  <div className="candidate-comparison-block">
                    <span className="label">Concorrente mais próximo</span>
                    <strong>{challengerSignal?.strategy || 'Nenhum concorrente forte'}</strong>
                    <span className="muted">{challengerSignal ? `Perdeu por peso ${(rawSignal?.diagnostics?.decisionWeight ?? rawSignal?.score ?? 0) - (challengerSignal.diagnostics?.decisionWeight ?? challengerSignal.score)} e confiança operacional menor.` : 'Sem outro cenário forte o bastante para desafiar a decisão atual.'}</span>
                    {challengerSignal ? <span className="muted">Perfil {getAdaptiveProfileLabel(challengerSignal.diagnostics?.adaptiveProfile)} • Estabilidade {challengerSignal.diagnostics?.stabilityIndex ?? 0}%</span> : null}
                  </div>
                </div>
              </>
            ) : (
              <div className="empty-state">
                <div className="h2">Sem ranking disponível</div>
                <p className="muted">A IA ainda não montou candidatos suficientes para comparar cenários da mesa.</p>
              </div>
            )}
          </div>

          <div className="card" style={{ marginTop: 16 }}>
            <div className="row space-between" style={{ marginBottom: 12 }}>
              <div>
                <div className="eyebrow">Snapshot premium do bridge</div>
                <h2 className="h2">Mesas sincronizadas e prontas para operação</h2>
              </div>
              <div className="muted">Atualizado em: {snapshot?.generatedAt ? new Date(snapshot.generatedAt).toLocaleString() : '-'}</div>
            </div>

            {!snapshot?.tables?.length ? (
              <div className="empty-state">
                <div className="h2">Nenhuma mesa ao vivo ingerida</div>
                <p className="muted">Envie eventos reais para /bridge/session, /bridge/bootstrap e /bridge/spin ou sincronize o legacy.</p>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Mesa</th>
                      <th>Provider</th>
                      <th>Online</th>
                      <th>Último número</th>
                      <th>Bootstrap</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.tables.slice(0, 8).map(item => (
                      <tr key={item.table.id}>
                        <td>{item.table.name}</td>
                        <td>{item.table.provider}</td>
                        <td>{item.table.online ? 'Sim' : 'Não'}</td>
                        <td>{item.table.lastSpinNumber ?? '-'}</td>
                        <td>{item.recentResults.length}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
