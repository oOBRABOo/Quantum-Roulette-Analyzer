import React, { useMemo, useState } from 'react';
import type { AdaptiveAiProfile, StrategyFamily } from '@qra/shared';
import { StatusBadge } from '@qra/ui';
import { defaultOperatorSettings, loadOperatorSettings, saveOperatorSettings, type OperatorSettings, type DecisionEngineMode, type GaleCycleMode, type GaleStyle, type OperatorMode, type StrategyDisplayMode, type StrategySlug } from '../lib/operatorSettings';

const galeOptions = [0, 1, 2, 3, 4, 5, 6];
const strategyFamilies: StrategyFamily[] = ['fusion', 'p2', 's72', 'ai'];
const individualStrategies: Array<{ slug: StrategySlug; label: string }> = [
  { slug: 'fusion', label: 'Fusion' },
  { slug: 'fusion-compact', label: 'Fusion Compacta 5' },
  { slug: 'p2', label: 'P2' },
  { slug: 'p2-compact', label: 'P2 Compacta 5' },
  { slug: 's72', label: '72' },
  { slug: 's72-compact', label: '72 Compacta 5' }
];

function SelectionPill({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" className={`selection-pill${active ? ' active' : ''}`} onClick={onClick}>
      {label}
    </button>
  );
}

export function SettingsPage() {
  const [settings, setSettings] = useState<OperatorSettings>(() => loadOperatorSettings());
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const operationPreview = useMemo(() => {
    if (settings.galeCount === 0) return 'Somente entrada principal, sem gales.';
    return `Entrada principal + ${settings.galeCount} gale${settings.galeCount > 1 ? 's' : ''}, modo ${settings.galeCycleMode === 'stop_on_win' ? 'para no win' : 'ciclo completo'}.`;
  }, [settings.galeCount, settings.galeCycleMode]);

  const strategyPreview = useMemo(() => {
    const familyLabel = settings.enabledFamilies.length >= 4 ? 'Fusion, P2, 72 e IA' : settings.enabledFamilies.map(item => item === 's72' ? '72' : item === 'ai' ? 'IA' : item.toUpperCase()).join(', ');
    const modeLabel = settings.strategyDisplayMode === 'originals' ? 'estratégias em si' : settings.strategyDisplayMode === 'alternatives' ? 'outras leituras' : 'todas as leituras';
    return `${modeLabel} • ${familyLabel}`;
  }, [settings.enabledFamilies, settings.strategyDisplayMode]);

  const decisionPreview = useMemo(() => {
    switch (settings.decisionEngineMode) {
      case 'strategies':
        return 'Bot guiado pelas estratégias clássicas e compactas.';
      case 'autonomous':
        return 'Bot em modo IA autônoma, buscando setores, vizinhos, atraso e pressão sem travar em uma base fixa.';
      default:
        return 'Bot híbrido: cruza suas estratégias com leitura autônoma de pressão, atraso, setores e vizinhos.';
    }
  }, [settings.decisionEngineMode]);

  const adaptivePreview = useMemo(() => {
    switch (settings.aiAdaptiveMode) {
      case 'conservative':
        return 'Prioriza estabilidade, menor risco e evita repetir candidato cedo demais.';
      case 'aggressive':
        return 'Aumenta a sensibilidade para pressão recente, clusters e movimentos fortes da roda.';
      case 'balanced':
        return 'Equilibra estabilidade estrutural e impulso recente da mesa.';
      default:
        return 'A IA decide automaticamente entre conservador, equilibrado e agressivo conforme o comportamento da mesa.';
    }
  }, [settings.aiAdaptiveMode]);

  const antiSpamPreview = useMemo(() => {
    if (!settings.antiSpamEnabled) return 'Filtro anti-spam desativado.';
    return `Cooldown de ${settings.entryCooldownSpins} giros, bloqueio da mesma estratégia por ${settings.sameStrategyLockSpins} giros e confirmação em ${settings.stableCyclesRequired} ciclos.`;
  }, [settings.antiSpamEnabled, settings.entryCooldownSpins, settings.sameStrategyLockSpins, settings.stableCyclesRequired]);

  const update = <K extends keyof OperatorSettings>(key: K, value: OperatorSettings[K]) => {
    setSettings(prev => ({ ...prev, [key]: value }));
  };

  const toggleFamily = (family: StrategyFamily) => {
    setSettings(prev => {
      const exists = prev.enabledFamilies.includes(family);
      const next = exists ? prev.enabledFamilies.filter(item => item !== family) : [...prev.enabledFamilies, family];
      return { ...prev, enabledFamilies: next.length ? next : prev.enabledFamilies };
    });
  };


  const toggleStrategy = (slug: StrategySlug) => {
    setSettings(prev => {
      const exists = prev.enabledStrategies.includes(slug);
      const next = exists ? prev.enabledStrategies.filter(item => item !== slug) : [...prev.enabledStrategies, slug];
      return { ...prev, enabledStrategies: next.length ? next : prev.enabledStrategies };
    });
  };

  const handleSave = () => {
    saveOperatorSettings(settings);
    setSavedAt(new Date().toLocaleTimeString());
  };

  const handleReset = () => {
    setSettings(defaultOperatorSettings);
    saveOperatorSettings(defaultOperatorSettings);
    setSavedAt(new Date().toLocaleTimeString());
  };

  return (
    <div className="container">
      <div className="hero">
        <div className="hero-copy">
          <div className="eyebrow">Configurações premium</div>
          <h1 className="h1">Controle operacional, gales e leitura da entrada</h1>
          <p className="lead">
            Ajuste a experiência do operador, selecione o número de gales da entrada e personalize o modo de execução
            do analisador sem sair do aplicativo comercial.
          </p>
        </div>
        <div className="hero-actions">
          <StatusBadge label={`Refresh ${settings.refreshSeconds}s`} tone="info" />
          <StatusBadge label={`${settings.galeCount} gale${settings.galeCount === 1 ? '' : 's'}`} tone={settings.galeCount ? 'warning' : 'neutral'} />
        </div>
      </div>

      <div className="settings-layout">
        <div className="card card-highlight">
          <div className="row space-between" style={{ marginBottom: 18 }}>
            <div>
              <div className="eyebrow">Gales de entrada</div>
              <h2 className="h2">Selecione quantos gales o operador deve considerar</h2>
              <p className="muted">Essa configuração passa a orientar o painel premium da entrada e o resumo operacional.</p>
            </div>
            <StatusBadge label={operationPreview} tone={settings.galeCount ? 'warning' : 'neutral'} />
          </div>

          <div className="settings-section">
            <div className="label">Número de gales</div>
            <div className="pill-row" style={{ marginTop: 10 }}>
              {galeOptions.map(option => (
                <SelectionPill
                  key={option}
                  active={settings.galeCount === option}
                  label={option === 0 ? 'Sem gale' : `${option} gale${option > 1 ? 's' : ''}`}
                  onClick={() => update('galeCount', option)}
                />
              ))}
            </div>
          </div>

          <div className="settings-grid settings-grid-2">
            <div className="card-soft">
              <div className="label">Modelo do gale</div>
              <div className="pill-row" style={{ marginTop: 10 }}>
                <SelectionPill active={settings.galeStyle === 'flat'} label="Fixo" onClick={() => update('galeStyle', 'flat' satisfies GaleStyle)} />
                <SelectionPill active={settings.galeStyle === 'martingale'} label="Progressivo" onClick={() => update('galeStyle', 'martingale' satisfies GaleStyle)} />
                <SelectionPill active={settings.galeStyle === 'custom'} label="Custom" onClick={() => update('galeStyle', 'custom' satisfies GaleStyle)} />
              </div>
              <p className="muted settings-help">Use fixo para leitura limpa, progressivo para escalada e custom para futuras rotinas personalizadas.</p>
            </div>

            <div className="card-soft">
              <div className="label">Ciclo operacional</div>
              <div className="pill-row" style={{ marginTop: 10 }}>
                <SelectionPill active={settings.galeCycleMode === 'stop_on_win'} label="Para no win" onClick={() => update('galeCycleMode', 'stop_on_win' satisfies GaleCycleMode)} />
                <SelectionPill active={settings.galeCycleMode === 'complete_cycle'} label="Ciclo completo" onClick={() => update('galeCycleMode', 'complete_cycle' satisfies GaleCycleMode)} />
              </div>
              <p className="muted settings-help">Escolha se a operação deve encerrar no primeiro win ou continuar até concluir a sequência configurada.</p>
            </div>
          </div>
        </div>

        <div className="card card-highlight">
          <div className="row space-between" style={{ marginBottom: 18 }}>
            <div>
              <div className="eyebrow">Cérebro do bot</div>
              <h2 className="h2">Escolha como o bot deve tomar a decisão da entrada</h2>
              <p className="muted">Troque entre estratégias puras, modo híbrido e IA autônoma. No híbrido o motor cruza Fusion, P2 e 72 com análise de setores, atraso, pressão e vizinhos da roda.</p>
            </div>
            <StatusBadge label={decisionPreview} tone="info" />
          </div>

          <div className="settings-grid settings-grid-2">
            <div className="card-soft">
              <div className="label">Modo do cérebro operacional</div>
              <div className="pill-row" style={{ marginTop: 10 }}>
                <SelectionPill active={settings.decisionEngineMode === 'strategies'} label="Estratégias" onClick={() => update('decisionEngineMode', 'strategies' satisfies DecisionEngineMode)} />
                <SelectionPill active={settings.decisionEngineMode === 'hybrid'} label="Híbrido" onClick={() => update('decisionEngineMode', 'hybrid' satisfies DecisionEngineMode)} />
                <SelectionPill active={settings.decisionEngineMode === 'autonomous'} label="IA autônoma" onClick={() => update('decisionEngineMode', 'autonomous' satisfies DecisionEngineMode)} />
              </div>
              <p className="muted settings-help">Use Estratégias para seguir apenas Fusion, P2 e 72. Use Híbrido para cruzar as estratégias com leitura inteligente. Use IA autônoma para deixar o bot decidir pelos números mais pressionados da roda.</p>
            </div>

            <div className="card-soft">
              <div className="label">Resumo da decisão</div>
              <div className="premium-summary-list" style={{ marginTop: 10 }}>
                <div><strong>Estratégias:</strong> Fusion, P2 e 72 continuam disponíveis.</div>
                <div><strong>IA autônoma:</strong> setores quentes, reversão estrutural, cluster da roda, vizinhos, atraso balanceado e setor balanceado.</div>
                <div><strong>Modo híbrido:</strong> o bot compara candidatos e escolhe o cenário mais forte, não a mesma estratégia sempre.</div>
              </div>
            </div>
          </div>
        </div>


        <div className="card card-highlight">
          <div className="row space-between" style={{ marginBottom: 18 }}>
            <div>
              <div className="eyebrow">Adaptação da IA por mesa</div>
              <h2 className="h2">Defina como a IA deve se adaptar ao comportamento atual da roleta</h2>
              <p className="muted">Esse modo adiciona memória curta por mesa, penalidade dinâmica para candidatos repetidos e troca automática entre perfis conforme a mesa acelera ou esfria.</p>
            </div>
            <StatusBadge label={adaptivePreview} tone="warning" />
          </div>

          <div className="settings-grid settings-grid-2">
            <div className="card-soft">
              <div className="label">Perfil adaptativo</div>
              <div className="pill-row" style={{ marginTop: 10 }}>
                {(['auto','conservative','balanced','aggressive'] as AdaptiveAiProfile[]).map(profile => (
                  <SelectionPill
                    key={profile}
                    active={settings.aiAdaptiveMode === profile}
                    label={profile === 'auto' ? 'Auto' : profile === 'conservative' ? 'Conservador' : profile === 'balanced' ? 'Equilibrado' : 'Agressivo'}
                    onClick={() => update('aiAdaptiveMode', profile)}
                  />
                ))}
              </div>
              <p className="muted settings-help">No modo Auto a IA escolhe o perfil conforme a volatilidade, repetição, cluster e pressão recente da mesa.</p>
            </div>

            <div className="card-soft">
              <div className="label">O que muda na prática</div>
              <div className="premium-summary-list" style={{ marginTop: 10 }}>
                <div><strong>Conservador:</strong> favorece estabilidade, win rate, baixo risco e reduz candidaturas repetidas.</div>
                <div><strong>Equilibrado:</strong> combina estrutura de 500 com pressão dos 50 recentes.</div>
                <div><strong>Agressivo:</strong> acelera sinais quando a roda forma cluster, repetição e pressão imediata.</div>
              </div>
            </div>
          </div>
        </div>

        <div className="card card-highlight">
          <div className="row space-between" style={{ marginBottom: 18 }}>
            <div>
              <div className="eyebrow">Modo de estratégias do bot</div>
              <h2 className="h2">Escolha se o bot deve mostrar as estratégias em si ou outras leituras</h2>
              <p className="muted">Você pode deixar o bot mostrar as coberturas originais, apenas leituras alternativas ou tudo junto, além de limitar por família estratégica.</p>
            </div>
            <StatusBadge label={strategyPreview} tone="info" />
          </div>

          <div className="settings-grid settings-grid-2">
            <div className="card-soft">
              <div className="label">O que o bot deve mostrar</div>
              <div className="pill-row" style={{ marginTop: 10 }}>
                <SelectionPill active={settings.strategyDisplayMode === 'originals'} label="Estratégias em si" onClick={() => update('strategyDisplayMode', 'originals' satisfies StrategyDisplayMode)} />
                <SelectionPill active={settings.strategyDisplayMode === 'alternatives'} label="Outras leituras" onClick={() => update('strategyDisplayMode', 'alternatives' satisfies StrategyDisplayMode)} />
                <SelectionPill active={settings.strategyDisplayMode === 'all'} label="Todas" onClick={() => update('strategyDisplayMode', 'all' satisfies StrategyDisplayMode)} />
              </div>
              <p className="muted settings-help">Use "Estratégias em si" para ver Fusion, P2 e 72 completas. Use "Outras leituras" para ver compactas e alternativas.</p>
            </div>

            <div className="card-soft">
              <div className="label">Estratégias individuais</div>
              <div className="pill-row" style={{ marginTop: 10 }}>
                {individualStrategies.map(item => (
                  <SelectionPill
                    key={item.slug}
                    active={settings.enabledStrategies.includes(item.slug)}
                    label={item.label}
                    onClick={() => toggleStrategy(item.slug)}
                  />
                ))}
              </div>
              <p className="muted settings-help">Ligue ou desligue Fusion, P2, 72 e também as versões compactas individualmente. Assim o bot mostra apenas o que você quer operar.</p>
            </div>

            <div className="card-soft">
              <div className="label">Famílias permitidas</div>
              <div className="pill-row" style={{ marginTop: 10 }}>
                {strategyFamilies.map(family => (
                  <SelectionPill
                    key={family}
                    active={settings.enabledFamilies.includes(family)}
                    label={family === 's72' ? '72' : family === 'ai' ? 'IA independente' : family.toUpperCase()}
                    onClick={() => toggleFamily(family)}
                  />
                ))}
              </div>
              <p className="muted settings-help">Desative famílias para o bot ocultar sinais dessa base. Assim você pode operar só com Fusion, só com P2, só com 72 ou qualquer combinação.</p>
            </div>
          </div>
        </div>

        <div className="card card-highlight">
          <div className="row space-between" style={{ marginBottom: 18 }}>
            <div>
              <div className="eyebrow">Refino do bot</div>
              <h2 className="h2">Evite entradas uma atrás da outra e exija confirmação mais limpa</h2>
              <p className="muted">Esse bloco controla o freio operacional do bot. Assim ele para de soltar entrada atrás de entrada e só libera operação quando houver estabilidade suficiente.</p>
            </div>
            <StatusBadge label={antiSpamPreview} tone={settings.antiSpamEnabled ? 'warning' : 'neutral'} />
          </div>

          <div className="settings-grid settings-grid-2">
            <div className="card-soft">
              <div className="label">Filtro anti-spam</div>
              <div className="pill-row" style={{ marginTop: 10 }}>
                <SelectionPill active={settings.antiSpamEnabled} label="Ligado" onClick={() => update('antiSpamEnabled', true)} />
                <SelectionPill active={!settings.antiSpamEnabled} label="Desligado" onClick={() => update('antiSpamEnabled', false)} />
              </div>
              <p className="muted settings-help">Quando ativo, o bot respeita cooldown entre entradas, exige repetição da leitura e bloqueia excesso da mesma estratégia.</p>
            </div>

            <div className="card-soft">
              <div className="label">Cooldown entre entradas</div>
              <div className="pill-row" style={{ marginTop: 10 }}>
                {[1,2,3,4,5,6].map(option => (
                  <SelectionPill key={option} active={settings.entryCooldownSpins === option} label={`${option} giro${option > 1 ? 's' : ''}`} onClick={() => update('entryCooldownSpins', option)} />
                ))}
              </div>
              <p className="muted settings-help">Depois de uma entrada confirmada, o bot precisa esperar essa quantidade mínima de giros antes de liberar uma nova operação.</p>
            </div>

            <div className="card-soft">
              <div className="label">Bloqueio da mesma estratégia</div>
              <div className="pill-row" style={{ marginTop: 10 }}>
                {[2,4,6,8,10].map(option => (
                  <SelectionPill key={option} active={settings.sameStrategyLockSpins === option} label={`${option} giros`} onClick={() => update('sameStrategyLockSpins', option)} />
                ))}
              </div>
              <p className="muted settings-help">Evita que Fusion, P2 ou 72 fiquem reaparecendo em sequência curta, mesmo que a leitura continue forte.</p>
            </div>

            <div className="card-soft">
              <div className="label">Ciclos de confirmação</div>
              <div className="pill-row" style={{ marginTop: 10 }}>
                {[1,2,3,4].map(option => (
                  <SelectionPill key={option} active={settings.stableCyclesRequired === option} label={`${option} ciclo${option > 1 ? 's' : ''}`} onClick={() => update('stableCyclesRequired', option)} />
                ))}
              </div>
              <p className="muted settings-help">O bot só confirma a entrada quando a mesma leitura continuar estável pelo número de ciclos configurado.</p>
            </div>

            <div className="card-soft">
              <div className="label">Score mínimo para confirmar</div>
              <div className="pill-row" style={{ marginTop: 10 }}>
                {[60,68,72,78,82].map(option => (
                  <SelectionPill key={option} active={settings.minScoreToConfirm === option} label={`${option}+`} onClick={() => update('minScoreToConfirm', option)} />
                ))}
              </div>
              <p className="muted settings-help">Quanto maior o score, mais seletivo o bot fica antes de sair de observação para entrada confirmada.</p>
            </div>

            <div className="card-soft">
              <div className="label">Checklist mínimo aprovado</div>
              <div className="pill-row" style={{ marginTop: 10 }}>
                {[3,4,5,6].map(option => (
                  <SelectionPill key={option} active={settings.minChecklistToConfirm === option} label={`${option}/6`} onClick={() => update('minChecklistToConfirm', option)} />
                ))}
              </div>
              <p className="muted settings-help">Exige mais confirmações operacionais antes do painel liberar a entrada. Ideal para reduzir spam de sinais.</p>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="eyebrow">Preferências gerais</div>
          <h2 className="h2">Painel, alertas e modo de leitura</h2>
          <div className="form-grid">
            <div>
              <div className="label">Tema visual</div>
              <select value={settings.theme} onChange={e => update('theme', e.target.value as OperatorSettings['theme'])}>
                <option value="premium-dark">Premium Dark</option>
                <option value="midnight-blue">Midnight Blue</option>
              </select>
            </div>
            <div>
              <div className="label">Atualização automática</div>
              <select value={settings.refreshSeconds} onChange={e => update('refreshSeconds', Number(e.target.value) as OperatorSettings['refreshSeconds'])}>
                <option value={4}>A cada 4 segundos</option>
                <option value={8}>A cada 8 segundos</option>
                <option value={12}>A cada 12 segundos</option>
              </select>
            </div>
            <div>
              <div className="label">Modo operacional</div>
              <select value={settings.operatorMode} onChange={e => update('operatorMode', e.target.value as OperatorMode)}>
                <option value="compact">Somente poucas fixas</option>
                <option value="all">Todas as estratégias</option>
              </select>
            </div>
            <div>
              <div className="label">Alertas</div>
              <select value={settings.alertsEnabled ? 'on' : 'off'} onChange={e => update('alertsEnabled', e.target.value === 'on')}>
                <option value="on">Ativos</option>
                <option value="off">Silenciosos</option>
              </select>
            </div>
          </div>

          <div className="settings-preview card-soft" style={{ marginTop: 16 }}>
            <div className="label">Resumo operacional salvo</div>
            <div className="settings-preview-grid">
              <div>
                <span className="muted">Entrada</span>
                <strong>1 entrada principal</strong>
              </div>
              <div>
                <span className="muted">Gales</span>
                <strong>{settings.galeCount}</strong>
              </div>
              <div>
                <span className="muted">Modelo</span>
                <strong>{settings.galeStyle === 'flat' ? 'Fixo' : settings.galeStyle === 'martingale' ? 'Progressivo' : 'Custom'}</strong>
              </div>
              <div>
                <span className="muted">Ciclo</span>
                <strong>{settings.galeCycleMode === 'stop_on_win' ? 'Para no win' : 'Completo'}</strong>
              </div>
              <div>
                <span className="muted">Estratégias</span>
                <strong>{settings.strategyDisplayMode === 'originals' ? 'Em si' : settings.strategyDisplayMode === 'alternatives' ? 'Outras' : 'Todas'}</strong>
              </div>
              <div>
                <span className="muted">Famílias</span>
                <strong>{settings.enabledFamilies.map(item => item === 's72' ? '72' : item === 'ai' ? 'IA' : item.toUpperCase()).join(', ')}</strong>
              </div>
              <div>
                <span className="muted">Individuais</span>
                <strong>{settings.enabledStrategies.join(', ')}</strong>
              </div>
              <div>
                <span className="muted">Anti-spam</span>
                <strong>{settings.antiSpamEnabled ? 'Ligado' : 'Desligado'}</strong>
              </div>
              <div>
                <span className="muted">Cooldown</span>
                <strong>{settings.entryCooldownSpins} giros</strong>
              </div>
              <div>
                <span className="muted">Mesma estratégia</span>
                <strong>{settings.sameStrategyLockSpins} giros</strong>
              </div>
              <div>
                <span className="muted">Confirmação</span>
                <strong>{settings.stableCyclesRequired} ciclos • score {settings.minScoreToConfirm}+ • checklist {settings.minChecklistToConfirm}/6</strong>
              </div>
            </div>
          </div>

          <div className="row" style={{ marginTop: 16 }}>
            <button className="button primary" onClick={handleSave}>Salvar preferências</button>
            <button className="button secondary" onClick={handleReset}>Restaurar padrão</button>
            {savedAt ? <span className="muted">Preferências salvas às {savedAt}</span> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
