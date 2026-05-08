import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PageHeader, StatusBadge } from '@qra/ui';
import { api, postApi } from '../lib/api';
import type { BridgeSnapshot } from '@qra/shared';

export function LegacyAnalyzerPage() {
  const [status, setStatus] = useState<string>('Pronto para sincronizar o bridge legado.');
  const [snapshot, setSnapshot] = useState<BridgeSnapshot | null>(null);
  const [frameState, setFrameState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [embedFallback, setEmbedFallback] = useState(false);
  const loadTimerRef = useRef<number | null>(null);

  async function loadSnapshot() {
    try {
      const response = await api<{ ok: boolean; data: BridgeSnapshot }>('/bridge/legacy/snapshot');
      setSnapshot(response.data);
    } catch {
      setSnapshot(null);
    }
  }

  useEffect(() => {
    loadSnapshot();
    const timer = window.setInterval(loadSnapshot, 5000);
    return () => window.clearInterval(timer);
  }, []);

  async function handleSync() {
    try {
      const response = await postApi<{ ok: boolean; data?: { imported?: number; reason?: string } }>('/bridge/legacy/sync', {});
      setStatus(response.ok ? `Bridge legado sincronizado. Mesas importadas: ${response.data?.imported ?? 0}.` : 'Não foi possível sincronizar o bridge legado.');
      loadSnapshot();
    } catch {
      setStatus('Falha ao sincronizar. Verifique se o legacy bridge está rodando em http://127.0.0.1:17333.');
    }
  }

  const activeCount = snapshot?.tables?.filter(item => item.table.online).length || 0;
  const iframeSrc = useMemo(() => `/legacy-analyzer.html?v=20&t=${Date.now()}`, []);

  useEffect(() => {
    loadTimerRef.current = window.setTimeout(() => {
      setEmbedFallback(true);
    }, 2200);
    return () => {
      if (loadTimerRef.current) window.clearTimeout(loadTimerRef.current);
    };
  }, [iframeSrc]);

  function openLegacySameTab() {
    window.location.assign(iframeSrc);
  }

  return (
    <div className="container">
      <PageHeader
        eyebrow="Legacy + comercial"
        title="Camada premium integrada ao analisador clássico"
        description="Aqui o produto novo preserva o dashboard original, mantendo o legado vivo dentro da experiência comercial para validação, suporte e operação híbrida."
        aside={<div className="row"><StatusBadge label={`${activeCount} mesas no legado`} tone={activeCount ? 'success' : 'warning'} pulse={Boolean(activeCount)} /><StatusBadge label={snapshot ? 'Snapshot legado disponível' : 'Aguardando bridge local'} tone={snapshot ? 'info' : 'warning'} pulse={Boolean(snapshot)} /></div>}
      />

      <div className="premium-command-grid" style={{ marginBottom: 18 }}>
        <div className="premium-command-card">
          <span className="premium-command-label">Mesas sincronizadas</span>
          <strong className="premium-kpi-value">{snapshot?.tables?.length ?? 0}</strong>
          <span className="muted">Snapshot local do bridge legado</span>
        </div>
        <div className="premium-command-card">
          <span className="premium-command-label">Mesas online</span>
          <strong className="premium-kpi-value">{activeCount}</strong>
          <span className="muted">Filtro premium para leitura viva</span>
        </div>
        <div className="premium-command-card">
          <span className="premium-command-label">Última atualização</span>
          <strong className="premium-kpi-value">{snapshot?.generatedAt ? new Date(snapshot.generatedAt).toLocaleTimeString() : '—'}</strong>
          <span className="muted">Monitoramento em janela curta</span>
        </div>
        <div className="premium-command-card">
          <span className="premium-command-label">Status</span>
          <strong className="premium-kpi-value">{snapshot ? 'Bridge pronto' : 'Aguardando'}</strong>
          <span className="muted">Sincronize para importar o legado</span>
        </div>
      </div>

      <div className="card card-highlight" style={{ marginBottom: 16 }}>
        <div className="row space-between" style={{ marginBottom: 12 }}>
          <div>
            <h2 className="h2">Central de sincronização</h2>
            <div className="muted">Conecte o app comercial ao bridge legado com um clique e acesse rapidamente os userscripts.</div>
          </div>
          <StatusBadge label="Legacy ativo" tone="success" pulse />
        </div>
        <div className="row" style={{ gap: 12, marginTop: 12, flexWrap: 'wrap' }}>
          <button className="button primary" onClick={handleSync}>Sincronizar bridge legado</button>
          <a className="button secondary" href="/legacy-assets/bridge/evolution-session-bridge.user.js" target="_blank" rel="noreferrer">Userscript Evolution</a>
          <a className="button secondary" href="/legacy-assets/bridge/pragmatic-session-bridge.user.js" target="_blank" rel="noreferrer">Userscript Pragmatic</a>
          <a className="button ghost" href={iframeSrc} target="_blank" rel="noreferrer">Abrir legacy direto</a>
          <a className="button ghost" href="http://127.0.0.1:17333/snapshot" target="_blank" rel="noreferrer">Snapshot local legado</a>
        </div>
        <div className="card-soft" style={{ marginTop: 14 }}>
          <strong>Status:</strong> {status}
        </div>
      </div>

      <div className="grid grid-2-premium" style={{ marginBottom: 16 }}>
        <div className="card-soft">
          <div className="label">Mesas sincronizadas</div>
          <div className="value-strong" style={{ marginTop: 10 }}>{snapshot?.tables?.length ?? 0}</div>
        </div>
        <div className="card-soft">
          <div className="label">Última atualização</div>
          <div className="value-medium" style={{ marginTop: 14 }}>{snapshot?.generatedAt ? new Date(snapshot.generatedAt).toLocaleString() : 'Sem snapshot'}</div>
        </div>
      </div>

      {embedFallback ? (
        <div className="card card-highlight" style={{ marginBottom: 16 }}>
          <div className="row space-between" style={{ gap: 12, flexWrap: 'wrap' }}>
            <div>
              <h2 className="h2">Modo compatibilidade do Legacy</h2>
              <div className="muted">O arquivo legado abre direto, mas a incorporação no painel falhou ou demorou demais. Para operação estável, abra o analisador clássico nesta aba.</div>
            </div>
            <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
              <button className="button primary" onClick={openLegacySameTab}>Abrir legacy nesta aba</button>
              <a className="button ghost" href={iframeSrc} target="_blank" rel="noreferrer">Abrir em nova aba</a>
            </div>
          </div>
        </div>
      ) : null}

      <div className="iframe-shell">
        <div className="row space-between" style={{ marginBottom: 10, flexWrap: 'wrap' }}>
          <StatusBadge label={frameState === 'ready' ? 'Legacy carregado' : frameState === 'error' ? 'Falha ao carregar legacy' : 'Carregando legacy'} tone={frameState === 'ready' ? 'success' : frameState === 'error' ? 'danger' : 'info'} pulse={frameState !== 'ready'} />
          <span className="muted">Se a tela escurecer, use "Abrir legacy direto" para validar o arquivo estático isolado.</span>
        </div>
        <iframe
          key={iframeSrc}
          title="Legacy Analyzer"
          src={iframeSrc}
          onLoad={() => {
            setFrameState('ready');
            setEmbedFallback(false);
            if (loadTimerRef.current) window.clearTimeout(loadTimerRef.current);
          }}
          onError={() => {
            setFrameState('error');
            setEmbedFallback(true);
          }}
          style={{ width: '100%', height: '78vh', border: 0, borderRadius: 16, background: '#060b18' }}
        />
      </div>
    </div>
  );
}
