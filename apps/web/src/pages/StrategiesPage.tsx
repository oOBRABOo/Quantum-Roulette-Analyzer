import React, { useEffect, useMemo, useState } from 'react';
import type { StrategySummary } from '@qra/shared';
import { StatusBadge } from '@qra/ui';
import { api } from '../lib/api';
import { loadOperatorSettings } from '../lib/operatorSettings';

export function StrategiesPage() {
  const [items, setItems] = useState<StrategySummary[]>([]);
  const [settings, setSettings] = useState(() => loadOperatorSettings());

  useEffect(() => {
    const onSettingsUpdated = () => setSettings(loadOperatorSettings());
    window.addEventListener('qra:operator-settings-updated', onSettingsUpdated as EventListener);
    return () => window.removeEventListener('qra:operator-settings-updated', onSettingsUpdated as EventListener);
  }, []);

  useEffect(() => {
    api<{ ok: boolean; items: StrategySummary[] }>('/strategies')
      .then(r => setItems(r.items))
      .catch(() => {});
  }, []);

  const originals = items.filter(s => s.kind === 'original');
  const alternatives = items.filter(s => s.kind === 'alternative');

  return (
    <div className="container">
      <div className="hero">
        <div className="hero-copy">
          <div className="eyebrow">Motor estratégico</div>
          <h1 className="h1">Estratégias operacionais prontas para leitura premium</h1>
          <p className="lead">Agora o bot pode mostrar as estratégias em si, leituras alternativas ou tudo junto, respeitando o modo escolhido nas configurações.</p>
        </div>
        <div className="hero-actions">
          <StatusBadge label={`Modo: ${settings.strategyDisplayMode === 'originals' ? 'estratégias em si' : settings.strategyDisplayMode === 'alternatives' ? 'outras leituras' : 'todas'}`} tone="info" />
        </div>
      </div>

      <div className="settings-grid settings-grid-2" style={{ marginBottom: 16 }}>
        <div className="card card-highlight">
          <div className="eyebrow">Estratégias em si</div>
          <h2 className="h2">Coberturas originais</h2>
          <p className="muted">Mostra a estratégia base completa, exatamente como ela opera na cobertura original.</p>
          <div className="row" style={{ marginTop: 14 }}>
            <span className="badge info">Fusion</span>
            <span className="badge info">P2</span>
            <span className="badge info">72</span>
          </div>
        </div>
        <div className="card">
          <div className="eyebrow">Outras leituras</div>
          <h2 className="h2">Alternativas e compactas</h2>
          <p className="muted">Mostra leituras mais seletivas, como compactas e microcoberturas dentro das estratégias originais.</p>
          <div className="row" style={{ marginTop: 14 }}>
            <span className="badge success">Compacta 5</span>
            <span className="badge success">Poucas fixas</span>
            <span className="badge success">Leitura 500/50</span>
          </div>
        </div>
      </div>

      <div className="eyebrow" style={{ marginBottom: 10 }}>Estratégias base</div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', marginBottom: 20 }}>
        {originals.map((s, index) => (
          <div className="card card-highlight" key={s.id}>
            <div className="row space-between" style={{ marginBottom: 10 }}>
              <div>
                <div className="label">Estratégia original #{index + 1}</div>
                <div className="h2" style={{ marginBottom: 4 }}>{s.name}</div>
              </div>
              <span className={`badge ${settings.enabledStrategies.includes(s.slug as any) ? 'success' : 'warning'}`}>{settings.enabledStrategies.includes(s.slug as any) ? 'Ligada no bot' : 'Desligada no bot'}</span>
            </div>
            <p className="muted" style={{ lineHeight: 1.7 }}>{s.description}</p>
          </div>
        ))}
      </div>

      <div className="eyebrow" style={{ marginBottom: 10 }}>Outras leituras do bot</div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
        {alternatives.map((s, index) => (
          <div className="card" key={s.id}>
            <div className="row space-between" style={{ marginBottom: 10 }}>
              <div>
                <div className="label">Estratégia alternativa #{index + 1}</div>
                <div className="h2" style={{ marginBottom: 4 }}>{s.name}</div>
              </div>
              <span className={`badge ${settings.enabledStrategies.includes(s.slug as any) ? 'success' : 'warning'}`}>{settings.enabledStrategies.includes(s.slug as any) ? 'Ligada no bot' : 'Desligada no bot'}</span>
            </div>
            <p className="muted" style={{ lineHeight: 1.7 }}>{s.description}</p>
            <div className="row" style={{ marginTop: 14 }}>
              <span className="badge info">Poucas fixas</span>
              <span className="badge info">Leitura 500/50</span>
              <span className="badge info">Alternativa</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
