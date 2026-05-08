import React from 'react';
import { PageHeader, StatusBadge } from '@qra/ui';

export function LoginPage() {
  return (
    <div className="container auth-shell">
      <PageHeader eyebrow="Acesso premium" title="Entre no Quantum Roulette Analyzer" description="Plataforma comercial com leitura ao vivo, integração com legacy, microcoberturas estratégicas e operação visual profissional." aside={<div className="row"><StatusBadge label="Operador grade" tone="success" pulse /><StatusBadge label="Bridge ready" tone="info" /></div>} />
      <div className="auth-card">
        <div className="card auth-panel auth-highlight">
          <div className="auth-stat-grid">
            <div className="auth-stat-card"><span className="label">Mesas simultâneas</span><strong>Multi-roleta</strong><span className="muted">Leitura viva e sincronizada.</span></div>
            <div className="auth-stat-card"><span className="label">Motor analítico</span><strong>Fusion • P2 • 72</strong><span className="muted">Confluência estrutural e timing.</span></div>
          </div>
          <div className="feature-list">
            <div className="feature-item"><span className="feature-dot" /><div><strong>Leitura viva por mesa</strong><div className="muted">Bridge sincronizado com dashboard comercial.</div></div></div>
            <div className="feature-item"><span className="feature-dot" /><div><strong>Entradas com poucas fixas</strong><div className="muted">Fusion, P2 e 72 em camada compacta.</div></div></div>
            <div className="feature-item"><span className="feature-dot" /><div><strong>Modo legacy integrado</strong><div className="muted">Preserva seu projeto clássico sem perder o produto novo.</div></div></div>
          </div>
        </div>
        <div className="card auth-panel">
          <div className="eyebrow">Login</div>
          <h2 className="h2">Acesso do cliente</h2>
          <div className="form-grid">
            <div>
              <div className="label">E-mail</div>
              <input placeholder="cliente@exemplo.com" />
            </div>
            <div>
              <div className="label">Senha</div>
              <input type="password" placeholder="••••••••" />
            </div>
          </div>
          <div className="row" style={{ marginTop: 16 }}>
            <button className="button primary">Entrar</button>
            <a className="button secondary" href="/register">Criar conta</a>
          </div>
          <div className="card-soft" style={{ marginTop: 18 }}>
            <div className="label">Acesso rápido</div>
            <div className="muted" style={{ marginTop: 8 }}>Use o menu superior para navegar pelo dashboard, mesas, estratégias, relatórios e camada legacy.</div>
          </div>
        </div>
      </div>
    </div>
  );
}
