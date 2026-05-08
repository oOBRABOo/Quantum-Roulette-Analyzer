import React, { useEffect, useMemo, useState } from 'react';
import type { BridgeSnapshot, TableSummary } from '@qra/shared';
import { RouletteBall, StatusBadge } from '@qra/ui';
import { api } from '../lib/api';

export function TablesPage() {
  const [items, setItems] = useState<TableSummary[]>([]);
  const [snapshot, setSnapshot] = useState<BridgeSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const [tablesResponse, snapshotResponse] = await Promise.all([
          api<{ ok: boolean; items: TableSummary[] }>('/tables'),
          api<{ ok: boolean; data: BridgeSnapshot }>('/bridge/snapshot')
        ]);
        if (!mounted) return;
        setItems(tablesResponse.items);
        setSnapshot(snapshotResponse.data);
        setError(null);
      } catch {
        if (!mounted) return;
        setError('Não foi possível carregar as mesas premium.');
      }
    }
    load();
    const timer = window.setInterval(load, 4000);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, []);

  const liveCount = useMemo(() => items.filter(item => item.online).length, [items]);

  return (
    <div className="container">
      <div className="hero">
        <div className="hero-copy">
          <div className="eyebrow">Monitoramento multi-mesa</div>
          <h1 className="h1">Mesas vivas, status operacional e leitura pronta</h1>
          <p className="lead">Cada mesa abaixo já consome os eventos do bridge e mostra se está online, qual foi o último número capturado e o tamanho da base histórica disponível.</p>
        </div>
        <div className="hero-actions">
          <a className="button primary" href="/dashboard">Voltar ao dashboard</a>
        </div>
      </div>

      <div className="card card-highlight" style={{ marginBottom: 16 }}>
        <div className="operator-header">
          <div>
            <div className="eyebrow">Central de monitoramento</div>
            <h2 className="h2" style={{ marginBottom: 6 }}>Mesa certa, leitura certa, operação mais segura</h2>
            <div className="muted">Use esta visão para validar rapidamente se a captura está coerente e se a base histórica está forte o suficiente para operar.</div>
          </div>
          <StatusBadge label={`${liveCount} mesas online`} tone={liveCount ? 'success' : 'warning'} pulse={Boolean(liveCount)} />
        </div>
      </div>

      {error ? <div className="card"><p>{error}</p></div> : null}

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', marginBottom: 16 }}>
        {items.map((t) => {
          const snapshotItem = snapshot?.tables.find(item => item.table.id === t.id);
          const recent = snapshotItem?.recentResults?.slice(0, 10) || [];
          return (
            <div key={t.id} className="card card-highlight table-card-premium">
              <div className="row space-between" style={{ marginBottom: 8 }}>
                <div>
                  <div className="label">Mesa</div>
                  <div className="value-medium">{t.name}</div>
                </div>
                <StatusBadge label={t.online ? 'Online' : 'Offline'} tone={t.online ? 'success' : 'warning'} pulse={Boolean(t.online)} />
              </div>

              <div className="stack">
                <div className="row">
                  <div className="card-soft metric-small" style={{ flex: 1 }}>
                    <span className="label">Provider</span>
                    <span className="value-medium">{t.provider}</span>
                  </div>
                  <div className="card-soft metric-small" style={{ flex: 1 }}>
                    <span className="label">Bootstrap</span>
                    <span className="value-medium">{t.bootstrapCount ?? 0}</span>
                  </div>
                </div>

                <div className="row">
                  <div className="card-soft metric-small" style={{ flex: 1 }}>
                    <span className="label">Último número</span>
                    <div style={{ marginTop: 8 }}>
                      {typeof t.lastSpinNumber === 'number' ? <RouletteBall number={t.lastSpinNumber} /> : <span className="muted">Sem leitura</span>}
                    </div>
                  </div>
                  <div className="card-soft metric-small" style={{ flex: 1 }}>
                    <span className="label">Status da captura</span>
                    <span className="value-medium">{snapshotItem ? 'Validada' : 'Aguardando'}</span>
                  </div>
                </div>

                <div className="card-soft metric-small">
                  <span className="label">Prévia dos recentes</span>
                  <div className="balls" style={{ marginTop: 10 }}>
                    {recent.length ? recent.map((n, idx) => <RouletteBall key={`${t.id}-${n}-${idx}`} number={n} />) : <span className="muted">Sem recentes no snapshot.</span>}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="card">
        <div className="row space-between" style={{ marginBottom: 12 }}>
          <h2 className="h2">Tabela operacional</h2>
          <StatusBadge label="Atualização automática a cada 4s" tone="info" />
        </div>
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
              {items.map(t => (
                <tr key={t.id}>
                  <td>{t.name}</td>
                  <td>{t.provider}</td>
                  <td>{t.online ? 'Sim' : 'Não'}</td>
                  <td>{t.lastSpinNumber ?? '-'}</td>
                  <td>{t.bootstrapCount ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
