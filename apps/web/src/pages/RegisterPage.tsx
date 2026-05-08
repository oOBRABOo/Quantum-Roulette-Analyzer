import React from 'react';
import { PageHeader, StatusBadge } from '@qra/ui';

export function RegisterPage() {
  return (
    <div className="container auth-shell">
      <PageHeader eyebrow="Onboarding comercial" title="Crie sua conta premium" description="Cadastro inicial para liberar o acesso ao painel comercial, histórico vivo e futuras camadas de licenciamento e assinatura." aside={<div className="row"><StatusBadge label="Setup rápido" tone="success" /><StatusBadge label="Planos escaláveis" tone="info" /></div>} />
      <div className="auth-card">
        <div className="card auth-panel auth-highlight">
          <div className="auth-stat-grid">
            <div className="auth-stat-card"><span className="label">Plano inicial</span><strong>Start, Pro e Premium</strong><span className="muted">Licenciamento preparado para crescer.</span></div>
            <div className="auth-stat-card"><span className="label">Experiência</span><strong>Legacy + comercial</strong><span className="muted">Você mantém o clássico e evolui o produto.</span></div>
          </div>
        </div>
        <div className="card auth-panel">
          <div className="eyebrow">Cadastro</div>
          <h2 className="h2">Novo cliente</h2>
          <div className="form-grid">
            <div>
              <div className="label">Nome</div>
              <input placeholder="Seu nome" />
            </div>
            <div>
              <div className="label">E-mail</div>
              <input placeholder="cliente@exemplo.com" />
            </div>
            <div>
              <div className="label">Senha</div>
              <input type="password" placeholder="••••••••" />
            </div>
            <div>
              <div className="label">Plano inicial</div>
              <select>
                <option>Start</option>
                <option>Pro</option>
                <option>Premium</option>
              </select>
            </div>
          </div>
          <div className="row" style={{ marginTop: 16 }}>
            <button className="button primary">Cadastrar</button>
            <a className="button secondary" href="/login">Voltar ao login</a>
          </div>
        </div>
      </div>
    </div>
  );
}
